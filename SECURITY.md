# Security Policy

## API Key Management

### Rotation Policy

## Initialization Replay Guard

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

4. **Error type:** `AdminError::InvalidCoSigner`

### Test coverage

See `contracts/niffyinsure/tests/admin_rotation.rs` for penetration test
scenarios covering missing/duplicate co-signer rejection and successful
co-signed acceptance.

## Quarterly External Penetration Testing

An external penetration test of the API and frontend application is scheduled
**quarterly** (every three months). This section documents the cadence, scope,
ownership, and the findings log used to track results.

### Cadence and scheduling

- **Frequency:** Once per quarter (Q1–Q4), targeting the production-equivalent
  staging environment plus a review of the deployed production surface.
- **Scheduling:** The security owner books the engagement at least 4 weeks
  before the quarter start and confirms the vendor and scope in writing.
- **Reminders:** A reminder is sent 6 weeks before the quarter start to book the
  vendor, and 1 week before the test window to confirm access and contacts.
- **Test window:** Each engagement runs within the first month of the quarter;
  results are triaged within 5 business days of report delivery.

### Scope

- **API:** All public and authenticated HTTP endpoints, authentication and
  session handling, authorization/tenant isolation, input validation, rate
  limiting, and SSRF-sensitive outbound integrations (webhooks, URL fetchers).
- **Frontend:** Authentication flows, claim filing, admin surfaces, client-side
  storage of tokens, CSP/security headers, and dependency exposure.
- **Out of scope:** Third-party vendor infrastructure and physical security.

### Ownership

| Role | Responsibility |
| --- | --- |
| Security owner | Schedules the engagement, owns the vendor relationship, and signs off on closure. |
| Backend owner | Triages and remediates API findings. |
| Frontend owner | Triages and remediates frontend findings. |
| Ops owner | Provides test access, environment snapshots, and verifies fixes in staging. |

### Findings log

Record every finding from each quarterly engagement in the table below. Add a
new row per finding; keep the log append-only and reference the quarter.

| ID | Quarter | Area (API/Frontend) | Finding | Severity | Remediation owner | Status | Target date |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PT-YYYY-QN-001 | | | | Critical/High/Medium/Low | | Open/In progress/Fixed/Accepted | |

Status legend: `Open` · `In progress` · `Fixed` · `Accepted` (risk accepted
with documented justification and expiry).

## Production Incident Response Runbook

Step-by-step response procedures for the top 10 most likely production
incidents. Each procedure lists detection signals, immediate containment,
remediation, and verification. Keep this runbook current as the system
evolves; when a new incident class is discovered, add it here.

General first steps for any incident:

1. Acknowledge the alert and open an incident channel.
2. Assign an incident commander and a scribe.
3. Capture the current state (logs, metrics, recent deploys) before changing
   anything.
4. Follow the specific procedure below, then verify recovery and write a
   post-incident review.

### 1. Contract initialization replay / re-initialization attempt

- **Detection:** `InitError::AlreadyInitialized` errors in contract logs;
  unexpected admin or token address changes.
- **Containment:** Confirm the deployed contract's `DataKey::Admin` is intact;
  pause any dependent backend jobs that submit init transactions.
- **Remediation:** No state change is possible once initialized — the guard
  reverts before any write. Identify the caller and block the source.
- **Verification:** Confirm admin and token addresses match the deployment
  record; confirm no partial writes occurred.

### 2. Unauthorized admin rotation attempt

- **Detection:** `AdminError::InvalidCoSigner` reverts; unexpected
  `accept_admin` calls; alerts on admin address change.
- **Containment:** Freeze admin operations; rotate the compromised key if
  compromise is suspected.
- **Remediation:** Reject the pending rotation; re-initiate a properly
  co-signed rotation from a trusted key.
- **Verification:** Confirm the current admin address is the expected one and
  that the co-signer requirement is enforced.

### 3. Compromised admin or treasury key

- **Detection:** Unexpected treasury sweeps, admin changes, or signing activity
  from an unknown location.
- **Containment:** Immediately initiate admin rotation with a co-signer; pause
  treasury sweeps.
- **Remediation:** Rotate all keys that may have been exposed; audit recent
  state changes for unauthorized mutations.
- **Verification:** Confirm new keys are active, old keys are revoked, and no
  unauthorized sweeps succeeded.

### 4. Oracle submission failure or tampered payloads

- **Detection:** Oracle signature verification failures; stale or missing
  oracle data; claim processing stalls.
- **Containment:** Disable automated claim processing that depends on oracle
  data; alert the oracle operator.
- **Remediation:** Reject tampered payloads (sign-then-verify reverts invalid
  signatures); re-submit valid signed data from the trusted oracle.
- **Verification:** Confirm oracle data is fresh and signatures verify; resume
  claim processing.

### 5. Backend chain module network mismatch

- **Detection:** Startup failure or chain calls failing with passphrase
  mismatch against `STELLAR_NETWORK`.
- **Containment:** Stop the affected backend instance; do not retry against the
  wrong network.
- **Remediation:** Correct `STELLAR_NETWORK` and the chain module passphrase
  configuration; redeploy.
- **Verification:** Confirm the instance starts cleanly and chain calls target
  the intended network.

### 6. Cross-tenant data exposure

- **Detection:** Alerts on cross-tenant query access; reports of data visible
  to the wrong tenant.
- **Containment:** Disable the affected endpoint or feature flag; preserve
  logs for investigation.
- **Remediation:** Identify the unscoped query, patch tenant scoping, and
  deploy; notify affected tenants per policy.
- **Verification:** Confirm all queries are tenant-scoped and cross-tenant
  access attempts are denied.

### 7. Claim filing abuse / rate-limit exhaustion

- **Detection:** Spikes in claim filing from a single wallet; rate-limit errors
  or degraded service.
- **Containment:** Confirm per-wallet rate limits are active; block abusive
  wallets if needed.
- **Remediation:** Tune limits if legitimate traffic is affected; investigate
  abuse patterns.
- **Verification:** Confirm limits reset correctly and legitimate claim filing
  succeeds.

### 8. Webhook SSRF or disallowed target

- **Detection:** Webhook delivery failures; alerts on non-allowlisted targets;
  SSRF re-validation disabling a webhook.
- **Containment:** Disable the offending webhook; review recent deliveries.
- **Remediation:** Remove or correct the webhook URL; confirm it is on the
  SSRF allowlist.
- **Verification:** Confirm re-validation passes and deliveries succeed to an
  allowlisted target.

### 9. JWT secret compromise or rotation failure

- **Detection:** Unexpected token validation failures; suspected secret leak;
  rotation job failure.
- **Containment:** Rotate the JWT secret immediately using the overlapping
  validity window; revoke sessions if compromise is confirmed.
- **Remediation:** Complete rotation, update all services, and confirm the old
  secret is retired after the overlap window.
- **Verification:** Confirm new tokens validate, old tokens expire as expected,
  and no service still uses the retired secret.

### 10. Data loss / disaster recovery event

- **Detection:** Storage corruption, accidental deletion, or region outage;
  failed health checks.
- **Containment:** Stop writes to the affected store; isolate the failure.
- **Remediation:** Execute `docs/ops/disaster-recovery-runbook.md` to restore
  from the latest verified backup.
- **Verification:** Confirm data integrity, measure RTO/RPO, and document the
  drill or recovery outcome.

## Mainnet Launch Readiness Checklist

Tracking issue: #1718. **Priority: Critical. Layer: All.**

All items below must be resolved before deploying with
`STELLAR_NETWORK=mainnet`. Each item lists its status, an owner placeholder,
and acceptance criteria. Update status as work lands; do not flip an item to
`Done` without the acceptance criteria being demonstrably met.

Status legend: `TODO` · `In progress` · `Blocked` · `Done`

### Contract

| Item | Status | Owner | Acceptance criteria |
| --- | --- | --- | --- |
| Multi-sig admin for treasury sweeps | TODO | @contract-owner | Treasury sweep entrypoints require M-of-N admin signatures; single-key sweep path removed; tests cover threshold and below-threshold rejection. |
| Event replay protection (nonce enforcement) | TODO | @contract-owner | Every state-changing event carries a monotonic nonce; replayed or out-of-order events revert; tests cover replay and gap cases. |
| Oracle sign-then-verify pipeline | TODO | @contract-owner | Oracle submissions are signed off-chain and verified on-chain before state mutation; invalid signatures revert; tests cover tampered payloads. |
| Admin rotation co-signer enforcement | TODO | @contract-owner | Admin rotation requires co-signature from the outgoing admin; unauthorized rotations revert; tests cover missing and mismatched co-signer. |

### Backend

| Item | Status | Owner | Acceptance criteria |
| --- | --- | --- | --- |
| Multi-tenant query isolation audit | TODO | @backend-owner | Audit confirms every query is scoped by tenant; cross-tenant access attempts are denied and covered by tests. |
| Chain module network passphrase validation | TODO | @backend-owner | Chain module validates the configured network passphrase against `STELLAR_NETWORK`; mismatches fail fast at startup. |
| Per-wallet rate limits for claim filing | TODO | @backend-owner | Claim filing is rate-limited per wallet; exceeding the limit returns a clear error; tests cover limit and reset behavior. |
| Webhook SSRF periodic re-validation | TODO | @backend-owner | Webhook URLs are re-validated on a schedule against the SSRF allowlist; newly disallowed targets are disabled and logged. |
| GDPR right-to-erasure implementation | TODO | @backend-owner | Erasure requests remove or anonymize all personal data across stores; audit trail retained; tests cover end-to-end erasure. |
| JWT secret rotation schedule | TODO | @backend-owner | Documented rotation schedule with overlapping validity window; rotation runbook exists and has been exercised. |

### Frontend

| Item | Status | Owner | Acceptance criteria |
| --- | --- | --- | --- |
| Cookie consent gate for analytics | TODO | @frontend-owner | Analytics load only after explicit consent; no tracking cookies set pre-consent; verified in browser. |
| Performance budget CI gate | TODO | @frontend-owner | CI fails when bundle size or key web-vitals exceed the documented budget. |
| Claim filing accessibility audit | TODO | @frontend-owner | Claim filing flow passes WCAG 2.1 AA audit; findings resolved or tracked with owners. |
| CSP allowlist audit and tighten | TODO | @frontend-owner | CSP allowlist reviewed; unused origins removed; policy enforced in production. |

### Ops

| Item | Status | Owner | Acceptance criteria |
| --- | --- | --- | --- |
| Contract E2E smoke tests on testnet | TODO | @ops-owner | Smoke suite runs against testnet in CI and passes on the release candidate. |
| gitleaks pre-commit hook installed | TODO | @ops-owner | gitleaks hook is installed and documented; a seeded secret is caught locally. |
| IPFS gateway allowlist enforcement | TODO | @ops-owner | Only allowlisted IPFS gateways are used; non-allowlisted gateways are rejected and logged. |
| Cargo audit exceptions reviewed | TODO | @ops-owner | Every `cargo audit` exception is reviewed, justified, and has an expiry date. |
| DR drill completed and documented | TODO | @ops-owner | DR drill executed per `docs/ops/disaster-recovery-runbook.md`; results documented with RTO/RPO measured. |
| Contract upgrade rollback procedure documented | TODO | @ops-owner | Rollback procedure documented and reviewed; steps verified in a dry run. |

## Production Incident Response Runbook

Step-by-step response procedures for the top 10 most likely production
incidents. Each procedure follows the same structure: **Detect**, **Contain**,
**Recover**, **Verify**, and **Post-incident**. During any incident, declare an
incident commander, open an incident channel, and record a timeline.

### 1. Contract re-initialization / replay attempt

- **Detect:** Alerts on `InitError::AlreadyInitialized` reverts or unexpected
  `initialize` invocations in contract logs.
- **Contain:** Confirm the deployed contract already has `DataKey::Admin` set;
  the replay guard should have reverted the call. Freeze any pending deploys.
- **Recover:** No state change is expected; if a revert did not occur, pause
  dependent services and escalate to `@contract-owner` immediately.
- **Verify:** Inspect instance storage for `DataKey::Admin` and `DataKey::Token`;
  confirm they match the intended deployment configuration.
- **Post-incident:** Review deploy pipeline access and rotate any keys that
  could have submitted the call.

### 2. Unauthorized admin rotation attempt

- **Detect:** Alerts on `AdminError::InvalidCoSigner` reverts or unexpected
  `accept_admin` calls.
- **Contain:** Confirm the co-signer requirement rejected the attempt; suspend
  pending rotation proposals.
- **Recover:** Re-issue the rotation with a verified, distinct co-signer if a
  legitimate rotation was in progress.
- **Verify:** Confirm current admin and pending admin addresses match the
  approved change record.
- **Post-incident:** Review key custody for the admin and co-signer roles.

### 3. Backend service outage / elevated 5xx rate

- **Detect:** Error-rate and latency alerts on the API; health checks failing.
- **Contain:** Roll back the most recent deployment if correlated with the
  spike; scale or restart unhealthy instances.
- **Recover:** Restore from the last known-good release; confirm database
  connectivity and migrations are consistent.
- **Verify:** Error rate and latency return to baseline; smoke tests pass.
- **Post-incident:** Capture logs and metrics; file a follow-up for root cause.

### 4. Database connectivity or migration failure

- **Detect:** Connection pool exhaustion alerts, failed migration jobs, or
  Prisma errors in logs.
- **Contain:** Stop rolling deploys; prevent further migrations from running.
- **Recover:** Restore from the latest verified backup if data is corrupted;
  otherwise fix forward with a reviewed migration.
- **Verify:** Application reads/writes succeed; row counts and integrity checks
  match expectations.
- **Post-incident:** Document the migration that failed and add a pre-deploy
  check to prevent recurrence.

### 5. Stellar network / RPC degradation

- **Detect:** Chain module errors, RPC timeouts, or `STELLAR_NETWORK`
  passphrase mismatch failures at startup.
- **Contain:** Confirm the configured network passphrase matches the target
  network; fail fast rather than retrying against the wrong network.
- **Recover:** Switch to a healthy RPC endpoint from the allowlist; retry
  queued operations once connectivity is restored.
- **Verify:** Chain module health checks pass; recent transactions confirm on
  the expected network.
- **Post-incident:** Review RPC failover configuration and alert thresholds.

### 6. Suspected secret leak (JWT, API keys, credentials)

- **Detect:** gitleaks alerts, unexpected auth failures, or reports of exposed
  credentials.
- **Contain:** Rotate the affected secret immediately using the documented
  rotation schedule with an overlapping validity window; revoke old values.
- **Recover:** Invalidate active sessions/tokens issued under the old secret;
  confirm services pick up the new secret.
- **Verify:** Old credentials are rejected; legitimate traffic authenticates
  successfully.
- **Post-incident:** Audit access logs for misuse and confirm gitleaks
  pre-commit hooks are installed.

### 7. Webhook SSRF or disallowed outbound target

- **Detect:** Alerts on webhook delivery failures or SSRF allowlist
  rejections.
- **Contain:** Disable the offending webhook target; confirm it is not on the
  SSRF allowlist.
- **Recover:** Re-validate webhook URLs against the allowlist and re-enable
  only verified targets.
- **Verify:** Outbound requests only reach allowlisted destinations; logs show
  rejections for disallowed targets.
- **Post-incident:** Review the periodic re-validation schedule and allowlist
  changes.

### 8. Rate-limit or abuse spike on claim filing

- **Detect:** Alerts on per-wallet rate-limit rejections or abnormal claim
  filing volume.
- **Contain:** Confirm per-wallet limits are enforced; block abusive wallets
  if needed.
- **Recover:** Allow limits to reset; adjust thresholds only with review.
- **Verify:** Legitimate claim filing succeeds; abusive traffic is throttled.
- **Post-incident:** Review limit configuration and abuse patterns.

### 9. Frontend CSP or analytics/consent regression

- **Detect:** CSP violation reports, analytics loading pre-consent, or
  accessibility regressions in the claim filing flow.
- **Contain:** Roll back the frontend release if violations are widespread;
  disable non-essential analytics.
- **Recover:** Restore the last known-good CSP allowlist and consent gate.
- **Verify:** No tracking cookies are set pre-consent; CSP violations return
  to zero; claim filing passes accessibility checks.
- **Post-incident:** Review CSP allowlist and consent gate changes.

### 10. Data erasure (GDPR) request failure

- **Detect:** Failed or incomplete right-to-erasure jobs; audit alerts.
- **Contain:** Halt further automated erasure runs until the failure is
  understood.
- **Recover:** Re-run erasure for affected subjects, ensuring personal data is
  removed or anonymized across all stores while retaining the audit trail.
- **Verify:** Confirm no personal data remains for the subject; audit trail is
  intact.
- **Post-incident:** Document the failure and add coverage for the erasure
  path.
