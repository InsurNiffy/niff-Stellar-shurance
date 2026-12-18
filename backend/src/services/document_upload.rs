use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use url::Url;

/// Hosts explicitly permitted for remote document fetches.
const ALLOWED_HOSTS: &[&str] = &[
    "docs.example.com",
    "uploads.example.com",
    "cdn.example.com",
];

/// Schemes permitted for remote document fetches.
const ALLOWED_SCHEMES: &[&str] = &["https"];

#[derive(Debug)]
pub enum SsrfError {
    InvalidUrl(String),
    DisallowedScheme(String),
    DisallowedHost(String),
    ResolutionFailed(String),
    BlockedAddress(IpAddr),
}

impl std::fmt::Display for SsrfError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SsrfError::InvalidUrl(e) => write!(f, "invalid URL: {}", e),
            SsrfError::DisallowedScheme(s) => write!(f, "disallowed URL scheme: {}", s),
            SsrfError::DisallowedHost(h) => write!(f, "disallowed host: {}", h),
            SsrfError::ResolutionFailed(e) => write!(f, "failed to resolve host: {}", e),
            SsrfError::BlockedAddress(ip) => write!(f, "blocked internal address: {}", ip),
        }
    }
}

impl std::error::Error for SsrfError {}

/// Returns true if the IP is internal, private, loopback, link-local, or otherwise
/// unsafe to fetch from a user-supplied URL.
fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => is_blocked_ipv6(v6),
    }
}

fn is_blocked_ipv4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_unspecified()
        // 0.0.0.0/8 "this network"
        || octets[0] == 0
        // 100.64.0.0/10 carrier-grade NAT
        || (octets[0] == 100 && (octets[1] & 0b1100_0000) == 64)
        // 192.0.0.0/24 IETF protocol assignments
        || (octets[0] == 192 && octets[1] == 0 && octets[2] == 0)
        // 198.18.0.0/15 benchmarking
        || (octets[0] == 198 && (octets[1] & 0b1111_1110) == 18)
        // 240.0.0.0/4 reserved
        || octets[0] >= 240
}

fn is_blocked_ipv6(ip: Ipv6Addr) -> bool {
    ip.is_loopback()
        || ip.is_unspecified()
        // Unique local addresses fc00::/7
        || (ip.segments()[0] & 0xfe00) == 0xfc00
        // Link-local fe80::/10
        || (ip.segments()[0] & 0xffc0) == 0xfe80
        // IPv4-mapped addresses ::ffff:0:0/96
        || ip.to_ipv4_mapped().map(is_blocked_ipv4).unwrap_or(false)
}

/// Validates a user-supplied document URL against the SSRF allow-list and
/// verifies that every resolved address is public. Must be called before
/// performing the actual fetch.
pub fn validate_document_url(raw_url: &str) -> Result<Url, SsrfError> {
    let url = Url::parse(raw_url).map_err(|e| SsrfError::InvalidUrl(e.to_string()))?;

    let scheme = url.scheme();
    if !ALLOWED_SCHEMES.contains(&scheme) {
        return Err(SsrfError::DisallowedScheme(scheme.to_string()));
    }

    let host = url
        .host_str()
        .ok_or_else(|| SsrfError::InvalidUrl("missing host".to_string()))?
        .to_ascii_lowercase();

    if !ALLOWED_HOSTS.contains(&host.as_str()) {
        return Err(SsrfError::DisallowedHost(host));
    }

    // Resolve the host and ensure no resolved address points at an internal target.
    let port = url.port_or_known_default().unwrap_or(443);
    let addrs = (host.as_str(), port)
        .to_socket_addrs()
        .map_err(|e| SsrfError::ResolutionFailed(e.to_string()))?;

    let mut resolved_any = false;
    for addr in addrs {
        resolved_any = true;
        if is_blocked_ip(addr.ip()) {
            return Err(SsrfError::BlockedAddress(addr.ip()));
        }
    }
    if !resolved_any {
        return Err(SsrfError::ResolutionFailed("no addresses".to_string()));
    }

    Ok(url)
}

/// Fetches a document from a user-supplied URL after SSRF validation.
/// Redirects are disabled so a validated URL cannot bounce to an internal target.
pub async fn fetch_document_from_url(raw_url: &str) -> Result<Vec<u8>, String> {
    let url = validate_document_url(raw_url).map_err(|e| e.to_string())?;

    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("failed to build HTTP client: {}", e))?;

    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("failed to fetch document: {}", e))?;

    if response.status().is_redirection() {
        return Err("redirects are not permitted for document URLs".to_string());
    }

    if !response.status().is_success() {
        return Err(format!("unexpected status: {}", response.status()));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("failed to read document body: {}", e))?;

    Ok(bytes.to_vec())
}
