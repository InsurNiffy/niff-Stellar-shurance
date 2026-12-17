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

## Mainnet Launch Readiness

Tracking checklist for all items that must be resolved before deploying with
`STELLAR_NETWORK=mainnet`. See [docs/launch-readiness-checklist.md](docs/launch-readiness-checklist.md)
for status, owners, and acceptance criteria. **Priority: Critical — Layer: All.**

## Production Incident Runbook

Step-by-step response procedures for the top 10 most likely production incidents.

### 1. Frontend outage / 5xx errors
1. Check the hosting provider status page and recent deployments.
2. Roll back to the last known-good deployment if the issue started after a release.
3. Verify `npm run build` passes locally and inspect CI logs for the failed build.
4. Confirm recovery via health checks and error-rate dashboards; post an incident note.

### 2. Backend API unavailable
1. Check process/container health and recent deploy or restart events.
2. Inspect application logs for crash loops, OOM, or unhandled exceptions.
3. Restart the service; if it recurs, roll back to the previous image.
4. Verify `/health` and key endpoints respond before closing the incident.

### 3. Database connectivity or performance degradation
1. Check database status, connection pool saturation, and slow-query logs.
2. Kill long-running or blocking queries; scale connections if exhausted.
3. Fail over to the replica if the primary is unhealthy.
4. Confirm latency and error rates return to baseline.

### 4. Redis / SSE real-time updates failing
1. Verify Redis connectivity and memory usage (`INFO memory`).
2. Restart Redis or fail over to the replica if unhealthy.
3. Confirm SSE clients reconnect and claim status updates resume.
4. Check pub/sub channel subscriptions are active across instances.

### 5. Stellar/Soroban RPC or network issues
1. Check the Stellar network status and the configured RPC endpoint.
2. Switch to a backup RPC provider via environment configuration if degraded.
3. Verify contract reads/writes and transaction submission recover.
4. Monitor for stuck or failed transactions and retry where safe.

### 6. Keeper jobs not running (claim deadlines, payouts, expiry)
1. Check keeper job logs and scheduler/cron status.
2. Verify the keeper wallet has sufficient balance and correct network config.
3. Restart the keeper process and confirm jobs process the backlog.
4. Confirm no missed deadlines require manual intervention.

### 7. Authentication / wallet connection failures
1. Check wallet provider status and the configured network passphrase.
2. Verify session/JWT signing keys and clock skew across instances.
3. Inspect auth logs for failed signature verification or expired tokens.
4. Confirm users can connect wallets and sign in again.

### 8. Elevated error rate after a deployment
1. Compare error rates and logs against the previous release.
2. Identify the offending change and roll back immediately if impact is high.
3. Reproduce locally or in staging and add a regression test.
4. Re-deploy only after the fix passes all quality gates.

### 9. Rate limiting / abuse or traffic spike
1. Check traffic dashboards and rate-limit metrics for the source.
2. Tighten rate limits or block abusive IPs at the edge.
3. Scale horizontally if the spike is legitimate.
4. Confirm legitimate traffic is served and abuse is mitigated.

### 10. Secret leak or unauthorized access
1. Rotate the affected credentials/secrets immediately.
2. Revoke compromised tokens and sessions; audit access logs.
3. Deploy updated configuration and verify old secrets no longer work.
4. Document the incident, root cause, and follow-up actions.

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
