# NiffyInsur

Decentralized insurance platform built on the Stellar/Soroban blockchain.

## Setup

```bash
# 1. Clone
git clone https://github.com/your-org/niff-Stellar-shurance.git && cd niff-Stellar-shurance

# 2. Install
cp frontend/.env.example frontend/.env.local   # fill in values
cd frontend && npm install

# 3. Run
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Requirements

- Node.js `>=22` (see `.nvmrc`)
- npm `>=10`

## Project Structure

```
frontend/src/
├── app/          # Next.js App Router routes & layouts
├── features/     # Feature modules: policies/, claims/, wallet/
│   └── <feature>/{components,hooks,api}/
├── components/ui/ # Shared primitive components (Shadcn-style)
├── lib/          # Utilities, Stellar SDK wrappers, schemas
└── styles/       # Global CSS and Tailwind theme tokens
```

## Quality Gates

```bash
npm run lint        # ESLint (fails on warnings)
npm run typecheck   # tsc --noEmit strict check
npm run build       # Production build
```

CI runs all three sequentially on every push/PR to `main`.

## Environment Variables

Copy `frontend/.env.example` → `frontend/.env.local`.

- `NEXT_PUBLIC_*` variables are safe for the browser.
- All other variables are **server-only** — never import them in Client Components.
  Use `import '@/lib/server-guard'` at the top of server-only modules to enforce this at build time.

## Load Testing (k6)

A k6 load test scenario for the claim submission endpoint lives in
`load-tests/claim-submission.js`. It models peak claim submission traffic with a
ramp-up, sustained peak, and ramp-down stage.

```bash
# Install k6: https://k6.io/docs/get-started/installation/
k6 run load-tests/claim-submission.js
```

Override the target and credentials via environment variables:

```bash
BASE_URL=http://localhost:3000 CLAIM_TOKEN=<jwt> k6 run load-tests/claim-submission.js
```

## Mainnet Launch Readiness

Tracking checklist for all items that must be resolved before deploying with
`STELLAR_NETWORK=mainnet`. See [docs/launch-readiness-checklist.md](docs/launch-readiness-checklist.md)
for status, owners, and acceptance criteria. **Priority: Critical — Layer: All.**

## Production Incident Runbook

Step-by-step response procedures for the top 10 likely production incidents.

### 1. Frontend outage / 5xx errors
1. Check the hosting provider status page and recent deployments.
2. Roll back to the last known-good deployment if the issue started after a release.
3. Verify `/api/health` and the homepage load; confirm error rates drop.
4. Post an incident update and open a follow-up issue with the root cause.

### 2. Backend API unavailable or elevated 5xx
1. Check the API process/container health and recent logs for crashes or OOM.
2. Restart the service if unhealthy; scale replicas if load-related.
3. Verify database and Redis connectivity from the API host.
4. Confirm error rates recover and record the timeline.

### 3. Database connection exhaustion / slow queries
1. Inspect active connections and long-running queries; kill runaway queries.
2. Check connection pool settings and recent query changes.
3. Add an index or roll back the offending change if identified.
4. Monitor connection count and latency until stable.

### 4. Redis / pub-sub failure (SSE real-time updates)
1. Check Redis health and memory usage; restart if unresponsive.
2. Verify SSE clients reconnect and claim status updates resume.
3. Confirm no message backlog or eviction storm in Redis logs.
4. Document the outage window for affected users.

### 5. Stellar/Soroban RPC degradation
1. Check the RPC provider status and switch to the fallback endpoint if configured.
2. Verify contract reads/writes and transaction submission recover.
3. Pause non-critical keeper jobs until RPC latency normalizes.
4. Notify users if transaction confirmation is delayed.

### 6. Keeper job failure (claim deadline / payout / expiry)
1. Check keeper logs for errors and the last successful run timestamp.
2. Re-run the failed job manually after fixing the cause (RPC, DB, config).
3. Verify pending claims/policies were processed and no duplicates occurred.
4. Add alerting if the failure was silent.

### 7. Oracle price feed stale or unavailable
1. Check the oracle feed freshness and last update timestamp.
2. Verify the sign-then-verify pipeline and fallback calculator behavior.
3. Pause payouts that depend on stale prices if thresholds are breached.
4. Resume once fresh data is confirmed.

### 8. Authentication / wallet connection failures
1. Check wallet provider status and the auth service logs.
2. Verify environment variables (network, RPC URL, signing keys) are correct.
3. Test connect/sign flow in a staging environment.
4. Communicate workaround (retry / alternate wallet) if provider-side.

### 9. Suspicious claim activity / potential fraud
1. Freeze the affected claim payout via the admin dispute control.
2. Review claim evidence, oracle scores, and audit logs.
3. Escalate to the governance/security owner and document findings.
4. Unfreeze or reject the claim per the decision.

### 10. Secret leak or unauthorized admin access
1. Rotate all potentially exposed secrets and revoke compromised keys.
2. Review admin audit logs for unauthorized actions and revert changes.
3. Force re-authentication and restrict access to affected accounts.
4. Document the incident and add preventive controls.

## Handsoff notes

<!-- handsoff-issue-1489 -->
- #1489: Backend — Support center: tickets, replies, captcha and FAQ
<!-- handsoff-issue-1490 -->
- #1490: Backend — Posts/announcements with sanitization, scheduling and feeds
<!-- handsoff-issue-1524 -->
- #1524: Frontend — Claim discussion thread
<!-- handsoff-issue-1528 -->
- #1528: Frontend — Vote delegation UI
<!-- handsoff-issue-1537 -->
- #1537: Frontend — Admin configuration: assets, feature flags and pause controls
<!-- handsoff-issue-1538 -->
- #1538: Frontend — Admin governance: voters, delegations and audit log
<!-- handsoff-issue-1539 -->
- #1539: Frontend — Admin content: FAQ and announcements

<!-- handsoff-issue-1479 -->
- #1479: Backend — Claim deadline and payout keeper jobs

<!-- handsoff-issue-818 -->
- #818: Contract — Claim ID overflow guard: u64 counter saturation handling and test

<!-- handsoff-issue-1446 -->
- #1446: Contract — Claim withdrawal and supplementary evidence

<!-- handsoff-issue-1678 -->
- #1678: Frontend: Dashboard card order — implement drag-to-reorder dashboard cards

<!-- handsoff-issue-1672 -->
- #1672: Frontend: Draft persistence — persist claim filing form across page refreshes

<!-- handsoff-issue-1715 -->
- #1715: Frontend: i18n — add missing translation keys for appeal and governance flows

<!-- handsoff-issue-1718 -->
- #1718: Tracking — Full platform launch readiness checklist (see `docs/launch-readiness-checklist.md`)

<!-- handsoff-issue-1708 -->
- #1708: Tracking — Oracle integration: price feed and fraud scoring cross-stack group (umbrella; `feature:oracle`)
  - Contract: sign-then-verify oracle pipeline, vet specialization validation
  - Backend: Prometheus treasury gauge from oracle data
  - Frontend: network status indicator with oracle feed display

<!-- handsoff-issue-1706 -->
- #1706: Tracking — Claim lifecycle: full end-to-end cross-stack issue group
  - Label: `feature:claim-lifecycle` (apply to this umbrella and all linked issues)
  - All linked issues must link back to this umbrella (#1706)
  - Scope covers all layers: contract, backend, frontend
  - Linked work:
    - Contract: status history log, keeper entrypoints, withdraw claim
    - Backend: policy expiry keeper, appeal finalize keeper, claim discussion threads
    - Frontend: discussion thread UI, TxStatusDialog

<!-- handsoff-issue-1619 -->
- #1619: Backend: SSE real-time updates — Redis pub/sub for multi-instance claim status

<!-- handsoff-issue-1782 -->
- #1782: C-14 Contract — External calculator integration with ABI check and fallback

<!-- handsoff-issue-1787 -->
- #1787: C-19 Contract — Policy transfer and beneficiary management

<!-- handsoff-issue-1800 -->
- #1800: C-32 Contract — Admin dispute: post-approval claim freeze before payout

<!-- handsoff-issue-1794 -->
- #1794: C-26 Contract — Claim payout: process_claim and PayoutTimeout handling

<!-- handsoff-issue-1784 -->
- #1784: C-16 Contract — initiate_policy: bind a policy and collect premium

<!-- handsoff-issue-1785 -->
- #1785: C-17 Contract — Policy read APIs with bounded pagination

<!-- handsoff-issue-1786 -->
- #1786: C-18 Contract — Policy lifecycle: renewal, grace period, termination, expiry

<!-- handsoff-issue-1855 -->
- #1855: F-07 Frontend — Design system: Button, Input, Badge, Card, Dialog primitives

<!-- handsoff-issue-1835 -->
- #1835: B-32 Backend — Support ticket module: contact form and staff reply flow

<!-- handsoff-issue-1837 -->
- #1837: B-34 Backend — Asset allowlist sync: AllowedAsset table from chain events

<!-- handsoff-issue-1795 -->
- #1795: C-27 Contract — Claim withdrawal and strike tracking

<!-- handsoff-issue-1796 -->
- #1796: C-28 Contract — Appeal mechanism: open, vote, and finalize appeal round

<!-- handsoff-issue-2037 -->
- #2037: Chore — k6 load tests for claim submission endpoint (`load-tests/claim-submission.js`)

<!-- handsoff-issue-2039 -->
- #2039: bug: N+1 query on policy list with holder profile join
