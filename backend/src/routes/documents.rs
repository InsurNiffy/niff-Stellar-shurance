use axum::{
    extract::State,
    http::StatusCode,
    response::IntoResponse,
    routing::post,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::Arc;

use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct UploadUrlRequest {
    pub url: String,
}

#[derive(Debug, Serialize)]
pub struct UploadUrlResponse {
    pub document_id: String,
    pub source_url: String,
}

/// Hosts explicitly permitted for document URL fetches.
const ALLOWED_HOSTS: &[&str] = &[
    "docs.example.com",
    "uploads.example.com",
    "cdn.example.com",
];

/// Schemes permitted for document URL fetches.
const ALLOWED_SCHEMES: &[&str] = &["https"];

/// Maximum number of redirects followed while fetching a document URL.
const MAX_REDIRECTS: usize = 5;

#[derive(Debug)]
pub enum SsrfError {
    InvalidUrl(String),
    DisallowedScheme(String),
    DisallowedHost(String),
    InternalAddress(IpAddr),
    TooManyRedirects,
    FetchFailed(String),
}

impl IntoResponse for SsrfError {
    fn into_response(self) -> axum::response::Response {
        let (status, message) = match self {
            SsrfError::InvalidUrl(m) => (StatusCode::BAD_REQUEST, m),
            SsrfError::DisallowedScheme(m) => (StatusCode::BAD_REQUEST, m),
            SsrfError::DisallowedHost(m) => (StatusCode::FORBIDDEN, m),
            SsrfError::InternalAddress(ip) => (
                StatusCode::FORBIDDEN,
                format!("refusing to fetch internal address: {ip}"),
            ),
            SsrfError::TooManyRedirects => {
                (StatusCode::BAD_GATEWAY, "too many redirects".to_string())
            }
            SsrfError::FetchFailed(m) => (StatusCode::BAD_GATEWAY, m),
        };
        (status, Json(serde_json::json!({ "error": message }))).into_response()
    }
}

/// Returns true when the IP is loopback, private, link-local, or otherwise
/// non-routable and therefore unsafe to fetch from a user-supplied URL.
fn is_internal_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_internal_ipv4(v4),
        IpAddr::V6(v6) => is_internal_ipv6(v6),
    }
}

fn is_internal_ipv4(ip: Ipv4Addr) -> bool {
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_unspecified()
        || ip.octets()[0] == 0
        || (ip.octets()[0] == 100 && (ip.octets()[1] & 0b1100_0000) == 64) // 100.64.0.0/10 CGNAT
        || (ip.octets()[0] == 169 && ip.octets()[1] == 254) // link-local
        || (ip.octets()[0] == 192 && ip.octets()[1] == 0 && ip.octets()[2] == 0) // 192.0.0.0/24
        || (ip.octets()[0] == 198 && (ip.octets()[1] & 0xfe) == 18) // 198.18.0.0/15
}

fn is_internal_ipv6(ip: Ipv6Addr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() {
        return true;
    }
    let segments = ip.segments();
    // Unique local addresses fc00::/7
    if (segments[0] & 0xfe00) == 0xfc00 {
        return true;
    }
    // Link-local fe80::/10
    if (segments[0] & 0xffc0) == 0xfe80 {
        return true;
    }
    // IPv4-mapped addresses ::ffff:0:0/96
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_internal_ipv4(v4);
    }
    false
}

/// Validates a candidate URL against the SSRF allow-list and resolves its
/// host to ensure it does not point at an internal address.
async fn validate_url(raw: &str) -> Result<url::Url, SsrfError> {
    let parsed = url::Url::parse(raw)
        .map_err(|e| SsrfError::InvalidUrl(format!("invalid url: {e}")))?;

    let scheme = parsed.scheme().to_ascii_lowercase();
    if !ALLOWED_SCHEMES.contains(&scheme.as_str()) {
        return Err(SsrfError::DisallowedScheme(format!(
            "scheme '{scheme}' is not allowed"
        )));
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| SsrfError::InvalidUrl("url is missing a host".to_string()))?
        .to_ascii_lowercase();

    if !ALLOWED_HOSTS.iter().any(|allowed| host == *allowed) {
        return Err(SsrfError::DisallowedHost(format!(
            "host '{host}' is not on the allow-list"
        )));
    }

    // Resolve the host and reject any address that is internal/private.
    let addrs = tokio::net::lookup_host((host.as_str(), parsed.port_or_known_default().unwrap_or(443)))
        .await
        .map_err(|e| SsrfError::FetchFailed(format!("dns resolution failed: {e}")))?;

    let mut resolved_any = false;
    for addr in addrs {
        resolved_any = true;
        if is_internal_ip(addr.ip()) {
            return Err(SsrfError::InternalAddress(addr.ip()));
        }
    }
    if !resolved_any {
        return Err(SsrfError::FetchFailed(
            "host did not resolve to any address".to_string(),
        ));
    }

    Ok(parsed)
}

/// Fetches a document from a user-supplied URL after SSRF validation,
/// re-validating every redirect target.
async fn fetch_document(url: &str) -> Result<Vec<u8>, SsrfError> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| SsrfError::FetchFailed(format!("http client error: {e}")))?;

    let mut current = validate_url(url).await?;

    for _ in 0..=MAX_REDIRECTS {
        let response = client
            .get(current.clone())
            .send()
            .await
            .map_err(|e| SsrfError::FetchFailed(format!("fetch failed: {e}")))?;

        if response.status().is_redirection() {
            let location = response
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| SsrfError::FetchFailed("redirect missing location".to_string()))?;
            let next = current
                .join(location)
                .map_err(|e| SsrfError::InvalidUrl(format!("invalid redirect url: {e}")))?;
            current = validate_url(next.as_str()).await?;
            continue;
        }

        if !response.status().is_success() {
            return Err(SsrfError::FetchFailed(format!(
                "upstream returned status {}",
                response.status()
            )));
        }

        let bytes = response
            .bytes()
            .await
            .map_err(|e| SsrfError::FetchFailed(format!("failed to read body: {e}")))?;
        return Ok(bytes.to_vec());
    }

    Err(SsrfError::TooManyRedirects)
}

pub async fn upload_from_url(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<UploadUrlRequest>,
) -> Result<Json<UploadUrlResponse>, SsrfError> {
    let bytes = fetch_document(&payload.url).await?;

    let document_id = state
        .documents
        .store_bytes(&bytes)
        .await
        .map_err(|e| SsrfError::FetchFailed(format!("failed to store document: {e}")))?;

    Ok(Json(UploadUrlResponse {
        document_id,
        source_url: payload.url,
    }))
}

pub fn router() -> Router<Arc<AppState>> {
    Router::new().route("/documents/upload-url", post(upload_from_url))
}
