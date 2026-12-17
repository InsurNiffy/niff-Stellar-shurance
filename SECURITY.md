

## Initialization Replay Guard

The contract's `initialize` entrypoint includes a replay guard that prevents
re-initialization after deployment. The guard works as follows:

1. **Check first, write never:** Before any state mutation, `initialize`
   checks `env.storage().instance().has(&DataKey::Admin)`. If the key exists,
   it returns `Err(InitError::AlreadyInitialized)` immediately.

2. **No partial writes:** Because the guard fires before `set_admin`,
   `set_token`, or any other storage write, a replay attempt cannot corrupt
   existing configuration — not even partially.

3. **Attacker scenarios blocked:**
   - Re-calling init with a different admin address → reverts
   - Re-calling init with a different token address → reverts
   - Re-calling init with the same arguments → reverts

4. **Error type:** `InitError::AlreadyInitialized` (discriminant 1)

### Test coverage

See `contracts/niffyinsure/tests/init_replay_guard.rs` for automated tests
that verify second-call revert behavior with same args, different admin, and
different token.

## Admin Rotation Co-Signer Requirement

The multi-step admin rotation flow enforces a co-signer requirement on the
`accept_admin` entrypoint to prevent a single compromised key from unilaterally
taking over admin control.

1. **Distinct co-signer required:** `accept_admin` requires a second address
   (`co_signer`) to authorize the rotation in addition to the pending new admin.

2. **Co-signer must be distinct:** The co-signer must differ from both the
   pending new admin and the current admin. A rotation where the co-signer
   equals either party is rejected.

3. **Attacker scenarios blocked:**
   - Calling `accept_admin` without a co-signer → reverts
   - Calling `accept_admin` with the co-signer equal to the new admin → reverts
   - Calling `accept_admin` with the co-signer equal to the current admin → reverts

4. **Error type:** `AdminError::InvalidCoSigner`

### Test coverage

See `contracts/niffyinsure/tests/admin_rotation.rs` for penetration test
scenarios covering missing/duplicate co-signer rejection and successful
co-signed acceptance.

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
