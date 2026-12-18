# Claim Evidence URL Sanitization — Design

## Purpose

Issue #2061: the document upload endpoint fetches user-supplied URLs. This design adds SSRF protection so the handler only fetches URLs that pass an allow-list and address validation, and rejects everything else before any network call is made.

## Scope

- In scope: URL validation performed by the document upload URL handler prior to fetching.
- Out of scope: unrelated upload flows, UI behavior, storage, and document processing.

## Validation Rules

A URL is accepted only if **all** of the following hold:

1. **Scheme allow-list** — only `https` (and `http` only when explicitly configured for local development). `file:`, `ftp:`, `gopher:`, `data:`, `javascript:` and any other scheme are rejected.
2. **Host allow-list** — the parsed hostname must match an entry in the configured allow-list (`DOCUMENT_UPLOAD_ALLOWED_HOSTS`). Matching is exact or a subdomain of an allow-listed domain (e.g. `cdn.example.com` matches `example.com`), never a substring match.
3. **No credentials in URL** — URLs containing `user:pass@` are rejected.
4. **No IP-literal hosts** — hostnames that parse as IPv4/IPv6 literals are rejected unless explicitly allow-listed.
5. **Private/internal address rejection** — after DNS resolution, every resolved address must be public. Reject loopback (`127.0.0.0/8`, `::1`), private (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`), link-local (`169.254/16`, `fe80::/10`), unspecified (`0.0.0.0`, `::`), and carrier-grade NAT (`100.64/10`) ranges.
6. **Port restriction** — only default ports (443 for https, 80 for http) unless explicitly allow-listed.

## Enforcement Flow

1. Parse the submitted URL with a strict URL parser; reject on parse failure.
2. Apply rules 1–4 and 6 synchronously (no network I/O).
3. Resolve the hostname and apply rule 5 to **all** returned addresses.
4. Pin the fetch to the validated resolved address (or re-validate immediately before the request) to prevent DNS-rebinding between validation and fetch.
5. Disable automatic redirect following; if redirects are required, re-run the full validation on each `Location` target and cap redirect depth.

Any failure returns a `400`/`422` validation error identifying the rejected URL; the handler must not perform the fetch.

## Configuration

- `DOCUMENT_UPLOAD_ALLOWED_HOSTS` — comma-separated allow-list of hostnames/domains. Empty by default (deny all).
- `DOCUMENT_UPLOAD_ALLOW_HTTP` — defaults to `false`; enables `http` for local development only.

## Error Handling

- Invalid/unsupported scheme, disallowed host, credentials present, IP literal, private address, or disallowed port → reject with a generic message (do not echo resolved internal addresses).
- DNS resolution failure → reject.

## Testing

- Unit tests for each rule: scheme, host allow-list (exact, subdomain, substring spoof like `example.com.evil.com`), credentials, IP literals, private/loopback/link-local ranges, ports.
- Integration test asserting the fetch is never invoked for rejected URLs.
- Redirect test asserting re-validation of redirect targets.
