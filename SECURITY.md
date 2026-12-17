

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
