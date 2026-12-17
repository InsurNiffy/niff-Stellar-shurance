# Security Policy

## API Key Management

### Rotation Policy

All API keys used by this project must be rotated on a regular schedule. Long-lived keys are not permitted.

- **Maximum key lifetime:** 90 days. Any key older than 90 days must be rotated immediately.
- **Rotation cadence:** Rotate keys at least every 90 days, and immediately upon suspected compromise or when a team member with access leaves.
- **Least privilege:** Issue keys with the minimum scopes required for their purpose. Prefer short-lived, scoped keys over broad, long-lived keys.
- **Storage:** Never commit API keys to the repository. Store them in the deployment platform's secret manager or environment configuration.

### Expiry Enforcement

API keys must carry an explicit expiry. Keys without an expiry, or with an expiry beyond the maximum lifetime, are considered non-compliant and must be replaced.

- Set an expiry (`expires_at`) on every key at creation time.
- Reject or disable keys that have passed their expiry.
- Audit keys periodically to confirm no long-lived or non-expiring keys remain in use.

### Rotation Reminders

Owners of API keys receive rotation reminder notifications:

- A reminder is sent when a key is approaching expiry (within 14 days of `expires_at`).
- A reminder is sent when a key is past expiry and still active, prompting immediate rotation or revocation.

### Audit Checklist

When auditing API keys:

1. List all active keys and their creation and expiry dates.
2. Flag any key with no expiry or a lifetime exceeding 90 days.
3. Rotate flagged keys and update dependent services.
4. Revoke keys that are no longer in use.
5. Confirm rotation reminders are enabled for all key owners.

## Reporting a Vulnerability

Please report security vulnerabilities privately to the maintainers rather than opening a public issue. Include steps to reproduce and any relevant details.
