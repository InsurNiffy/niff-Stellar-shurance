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

## Database Connection Pooling (Production)

Production deployments should front PostgreSQL with **PgBouncer** in transaction
pooling mode to keep connection counts bounded across app instances.

### PgBouncer settings

```ini
[databases]
niffy = host=postgres port=5432 dbname=niffy

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 25
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3
server_idle_timeout = 600
server_lifetime = 3600
query_wait_timeout = 30
```

Notes:

- Use `pool_mode = transaction` (not `session`) so connections are returned
  after each transaction; avoid session-level features (advisory locks,
  `SET` outside transactions) unless scoped to a transaction.
- Point the app at PgBouncer (`DATABASE_URL` host/port) rather than PostgreSQL
  directly, and keep `statement_cache_size=0` on the client when using
  transaction pooling with prepared statements.
- Size `max_client_conn` above the total of all app instances' pool sizes.

### Optimal pool sizes

| Deployment            | App instances | Pool per instance | PgBouncer `default_pool_size` |
|-----------------------|---------------|-------------------|-------------------------------|
| Small (staging)       | 1–2           | 10                | 10                            |
| Medium (production)   | 3–5           | 20                | 25                            |
| Large (production)    | 6–10          | 20                | 40                            |

Rule of thumb: keep total PostgreSQL server connections at or below
`2 × vCPU` of the database host, and set each app instance's pool to
`default_pool_size / app_instances` (minimum 5).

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

<!-- handsoff-issue-2031 -->
- #2031: bug: memory leak in Horizon event listener after 24h uptime
