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

## Mainnet Launch Readiness

Tracking checklist for all items that must be resolved before deploying with
`STELLAR_NETWORK=mainnet`. See [docs/launch-readiness-checklist.md](docs/launch-readiness-checklist.md)
for status, owners, and acceptance criteria. **Priority: Critical — Layer: All.**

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
