use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use url::Url;

/// Error returned when a user-supplied URL fails SSRF validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UrlValidationError {
    InvalidUrl(String),
    DisallowedScheme(String),
    DisallowedHost(String),
    ResolutionFailed(String),
    InternalAddress(IpAddr),
}

impl std::fmt::Display for UrlValidationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            UrlValidationError::InvalidUrl(msg) => write!(f, "invalid URL: {}", msg),
            UrlValidationError::DisallowedScheme(scheme) => {
                write!(f, "URL scheme '{}' is not allowed", scheme)
            }
            UrlValidationError::DisallowedHost(host) => {
                write!(f, "host '{}' is not in the allow-list", host)
            }
            UrlValidationError::ResolutionFailed(msg) => {
                write!(f, "failed to resolve host: {}", msg)
            }
            UrlValidationError::InternalAddress(ip) => {
                write!(f, "host resolves to disallowed internal address {}", ip)
            }
        }
    }
}

impl std::error::Error for UrlValidationError {}

/// Schemes permitted for document URL fetches.
const ALLOWED_SCHEMES: &[&str] = &["https"];

/// Hosts explicitly permitted for document URL fetches.
/// Extend this list (or load it from configuration) to allow additional sources.
const ALLOWED_HOSTS: &[&str] = &[
    "docs.google.com",
    "drive.google.com",
    "dropbox.com",
    "www.dropbox.com",
    "onedrive.live.com",
    "1drv.ms",
    "github.com",
    "raw.githubusercontent.com",
];

/// Returns true if the given IP address is internal, private, loopback, link-local,
/// or otherwise unsafe to fetch from (SSRF protection).
pub fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_disallowed_ipv4(v4),
        IpAddr::V6(v6) => is_disallowed_ipv6(v6),
    }
}

fn is_disallowed_ipv4(ip: Ipv4Addr) -> bool {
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

fn is_disallowed_ipv6(ip: Ipv6Addr) -> bool {
    let segments = ip.segments();
    ip.is_loopback()
        || ip.is_unspecified()
        // Unique local addresses fc00::/7
        || (segments[0] & 0xfe00) == 0xfc00
        // Link-local fe80::/10
        || (segments[0] & 0xffc0) == 0xfe80
        // IPv4-mapped addresses ::ffff:0:0/96 — validate the embedded IPv4
        || ip.to_ipv4_mapped().map(is_disallowed_ipv4).unwrap_or(false)
}

/// Validates a user-supplied document URL before fetching it.
///
/// Enforces an allow-list of schemes and hosts, and rejects any host that
/// resolves to an internal/private/loopback/link-local address.
pub fn validate_document_url(raw_url: &str) -> Result<Url, UrlValidationError> {
    let url = Url::parse(raw_url).map_err(|e| UrlValidationError::InvalidUrl(e.to_string()))?;

    let scheme = url.scheme().to_ascii_lowercase();
    if !ALLOWED_SCHEMES.contains(&scheme.as_str()) {
        return Err(UrlValidationError::DisallowedScheme(scheme));
    }

    let host = url
        .host_str()
        .ok_or_else(|| UrlValidationError::InvalidUrl("missing host".to_string()))?
        .to_ascii_lowercase();

    if !ALLOWED_HOSTS.contains(&host.as_str()) {
        return Err(UrlValidationError::DisallowedHost(host));
    }

    // Resolve the host and ensure none of the resolved addresses are internal.
    let port = url.port_or_known_default().unwrap_or(443);
    let addrs = (host.as_str(), port)
        .to_socket_addrs()
        .map_err(|e| UrlValidationError::ResolutionFailed(e.to_string()))?;

    let mut resolved_any = false;
    for addr in addrs {
        resolved_any = true;
        if is_disallowed_ip(addr.ip()) {
            return Err(UrlValidationError::InternalAddress(addr.ip()));
        }
    }

    if !resolved_any {
        return Err(UrlValidationError::ResolutionFailed(
            "no addresses resolved".to_string(),
        ));
    }

    Ok(url)
}

/// Validates a redirect target URL. Redirects must be re-validated to prevent
/// SSRF bypasses via open redirects.
pub fn validate_redirect_url(raw_url: &str) -> Result<Url, UrlValidationError> {
    validate_document_url(raw_url)
}
