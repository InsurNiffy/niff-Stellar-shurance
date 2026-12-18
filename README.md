# Notifications

## Batch digest notifications for low-priority updates

Low-priority notification updates are no longer sent as individual emails. Instead, they are grouped into a single digest notification so recipients receive one consolidated message rather than many separate emails.

### Digest frequency configuration

The digest frequency is configurable and supports two modes:

- `daily` — low-priority updates are batched and delivered once per day.
- `weekly` — low-priority updates are batched and delivered once per week.

Set the digest frequency to either `daily` or `weekly` to control how often low-priority updates are delivered.

### Non-low-priority notifications

Notifications that are not classified as low-priority continue to be delivered individually, preserving the existing notification behavior. Only low-priority updates are batched into digests.

- Node.js `>=22` (see `.nvmrc`)
- npm `>=10`

## Local Development Seed Data

Populate your local database with realistic sample users, policies, and claims
(claims reference existing policies and users) for development and manual QA.

```bash
# From the repo root — seeds the local database only
npm run seed:dev
```

The seed script refuses to run when `NODE_ENV=production` or when the database
URL points at a non-local host, so it cannot touch production data. It is
idempotent: re-running it upserts the same sample records instead of
duplicating them.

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

## Stellar Testnet Sandbox (QA / Staging)

For QA and staging test runs, point the app at Stellar **testnet** so no real
funds are ever used. Set the following in `frontend/.env.local` (and the
backend `.env` for server-side jobs):

```bash
STELLAR_NETWORK=testnet
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
NEXT_PUBLIC_SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
```

- Fund test accounts with Friendbot (testnet only):
  `curl "https://friendbot.stellar.org?addr=<TESTNET_PUBLIC_KEY>"`
- Testnet keys and assets are throwaway — never reuse mainnet secrets here.
- Leave `STELLAR_NETWORK=mainnet` untouched for production; the sandbox config
  above is isolated to QA/staging environments.

## Database Connection Pooling (Production)

Production deployments sit behind **PgBouncer** in front of PostgreSQL to keep
connection counts bounded as service instances scale horizontally.

### PgBouncer settings

| Setting | Value | Notes |
| --- | --- | --- |
| `pool_mode` | `transaction` | Required for high concurrency; avoids holding a server connection per idle client. |
| `max_client_conn` | `1000` | Upper bound on client connections accepted by PgBouncer. |
| `default_pool_size` | `20` | Server connections per user/database pair. |
| `min_pool_size` | `5` | Warm connections kept ready to avoid cold-start latency. |
| `reserve_pool_size` | `5` | Extra connections allowed when the pool is saturated. |
| `reserve_pool_timeout` | `3` | Seconds a client waits before a reserve connection is granted. |
| `server_idle_timeout` | `600` | Close idle server connections after 10 minutes. |
| `server_lifetime` | `3600` | Recycle server connections hourly. |
| `client_idle_timeout` | `300` | Drop idle client connections after 5 minutes. |
| `query_wait_timeout` | `30` | Fail queries that wait longer than 30s for a connection. |

> Note: `transaction` pooling does not support session-level features (prepared
> statements, `SET` session state, advisory locks). Ensure the application does
> not rely on these, or use `session` pooling for those specific connections.

### Sizing pools

Size pools relative to the database's `max_connections` and the number of
service instances:

```
total_server_connections = instances × default_pool_size
```

Keep `total_server_connections` comfortably below PostgreSQL's
`max_connections` (leave headroom for admin, migrations, and monitoring):

- Reserve ~20% of `max_connections` for non-pooled connections.
- Example: `max_connections = 200`, 4 app instances →
  `default_pool_size = floor(200 × 0.8 / 4) = 40` (cap at `20`–`25` per pool
  for predictable latency).
- Prefer more, smaller pools over one large pool; scale instances before
  raising `default_pool_size`.
- Monitor `pgbouncer.pools` and `pgbouncer.stats` to tune `reserve_pool_size`
  under load.

## Local Development Seed Data

To populate your local database with realistic test data (users, policies, and
claims) for development, run the seed script from the backend directory:

```bash
cd backend
npm run seed
```

The seed script is intended for local development only and should never be run
against production databases. It creates sample users, policies, and claims so
the dashboard, policy, and claim flows can be exercised without manual setup.

## API Integration Guide (Partners)

This guide walks partners through integrating with the NiffyInsur REST and
GraphQL APIs. It covers credentials, environment configuration, concrete
request/response examples, and error handling.

### 1. Credentials & Environment Configuration

1. Request partner API credentials from the NiffyInsur team. You will receive:
   - `PARTNER_API_KEY` — sent as a bearer token on every request.
   - `PARTNER_API_SECRET` — used only server-side to sign requests; never ship it to a browser or mobile client.
2. Configure your environment (server-side only):

```bash
# .env.local (server-only — do NOT prefix with NEXT_PUBLIC_)
NIFFY_API_BASE_URL=https://api.niffyinsur.example
NIFFY_GRAPHQL_URL=https://api.niffyinsur.example/graphql
PARTNER_API_KEY=your-api-key
PARTNER_API_SECRET=your-api-secret
```

3. Point at the sandbox first (`https://sandbox.api.niffyinsur.example`) and
   switch to production only after your integration passes sandbox checks.

### 2. REST API Integration

All REST requests require the `Authorization` header and `Content-Type`.

**Step 1 — Verify connectivity**

```bash
curl -X GET "$NIFFY_API_BASE_URL/v1/health" \
  -H "Authorization: Bearer $PARTNER_API_KEY"
```

Response:

```json
{ "status": "ok", "version": "1.0.0" }
```

**Step 2 — Create a policy**

```bash
curl -X POST "$NIFFY_API_BASE_URL/v1/policies" \
  -H "Authorization: Bearer $PARTNER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "asset": "XLM",
    "coverageAmount": "1000.00",
    "beneficiary": "GABC...XYZ"
  }'
```

Response (`201 Created`):

```json
{
  "id": "pol_123",
  "status": "active",
  "asset": "XLM",
  "coverageAmount": "1000.00",
  "createdAt": "2025-01-01T00:00:00Z"
}
```

**Step 3 — File a claim**

```bash
curl -X POST "$NIFFY_API_BASE_URL/v1/policies/pol_123/claims" \
  -H "Authorization: Bearer $PARTNER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "description": "Covered event", "evidence": ["https://..."] }'
```

### 3. GraphQL API Integration

GraphQL requests are `POST`ed to `NIFFY_GRAPHQL_URL` with the same bearer
token.

**Step 1 — Query a policy**

```bash
curl -X POST "$NIFFY_GRAPHQL_URL" \
  -H "Authorization: Bearer $PARTNER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "query($id: ID!) { policy(id: $id) { id status asset coverageAmount } }",
    "variables": { "id": "pol_123" }
  }'
```

Response:

```json
{
  "data": {
    "policy": {
      "id": "pol_123",
      "status": "active",
      "asset": "XLM",
      "coverageAmount": "1000.00"
    }
  }
}
```

**Step 2 — Mutate (file a claim)**

```bash
curl -X POST "$NIFFY_GRAPHQL_URL" \
  -H "Authorization: Bearer $PARTNER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "mutation($policyId: ID!, $description: String!) { fileClaim(policyId: $policyId, description: $description) { id status } }",
    "variables": { "policyId": "pol_123", "description": "Covered event" }
  }'
```

### 4. Error Handling

REST errors return a non-2xx status with a JSON body:

```json
{ "error": { "code": "POLICY_NOT_FOUND", "message": "No policy with id pol_999" } }
```

GraphQL errors return `200` with an `errors` array:

```json
{ "data": null, "errors": [{ "message": "Policy not found", "extensions": { "code": "POLICY_NOT_FOUND" } }] }
```

Guidance:

- `401` / `UNAUTHENTICATED` — missing or invalid `PARTNER_API_KEY`; rotate credentials.
- `403` / `FORBIDDEN` — key lacks scope for the resource.
- `404` / `NOT_FOUND` — resource does not exist; verify the ID.
- `422` / `VALIDATION_ERROR` — inspect `message` and fix the payload.
- `429` — back off with exponential retry and honor `Retry-After`.
- `5xx` — retry idempotent requests with backoff; log the request ID for support.

Always check both the HTTP status and the response body before treating a
request as successful.

## Load Testing (k6)

k6 load tests live in `load-tests/`. The claim submission scenario models peak
traffic with ramping VUs to validate throughput:

```bash
# Install k6: https://k6.io/docs/get-started/installation/
k6 run load-tests/claim-submission.js \
  -e BASE_URL=http://localhost:3000 \
  -e CLAIM_ENDPOINT=/api/claims \
  -e AUTH_TOKEN=<token>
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

<!-- handsoff-issue-2086 -->
- #2086: feat: admin dashboard with KPI overview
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
- #1619: Backend: SSE real-time updates — Redis pub/sub for multi-instanc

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

<!-- handsoff-issue-2060 -->
- #2060: feat: multi-sig wallet support for enterprise policy approvals

<!-- handsoff-issue-2061 -->
- #2061: security: add SSRF protection to document upload URL handler

<!-- handsoff-issue-2062 -->
- #2062: feat: Stellar testnet sandbox environment for QA

<!-- handsoff-issue-2078 -->
- #2078: bug: email notifications sent in wrong locale for international users

<!-- handsoff-issue-2083 -->
- #2083: chore: consolidate notification templates into a single template engine

<!-- handsoff-issue-2103 -->
- #2103: perf: lazy-load heavy components on the quote page

<!-- handsoff-issue-2102 -->
- #2102: perf: cache policy list responses in Redis with 60s TTL

<!-- handsoff-issue-2130 -->
- #2130: docs: OpenAPI spec is out of sync with actual endpoints

<!-- handsoff-issue-2037 -->
- #2037: Chore — k6 load tests for claim submission endpoint (`load-tests/claim-submission.js`)

<!-- handsoff-issue-2039 -->
- #2039: bug: N+1 query on policy list with holder profile join

<!-- handsoff-issue-2118 -->
- #2118: feat: IP allowlist for admin panel access

<!-- handsoff-2066 -->
- #2066: feat: IP allowlist for admin panel access

<!-- handsoff-issue-2067 -->
- #2067: bug: incorrect sequence number error on rapid consecutive transactions
