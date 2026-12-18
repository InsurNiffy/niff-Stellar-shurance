# Contributing

## Security: Quarterly Penetration Testing

To keep the API and frontend application hardened, we run an **external penetration test every quarter**.

### Cadence & Scheduling

- **Frequency:** Quarterly (once every 3 months).
- **Target window:** The first two weeks of each quarter (Jan, Apr, Jul, Oct).
- **Reminder:** The security owner opens a tracking issue at least **4 weeks before** the window and confirms the external vendor booking.
- **Owner:** Security lead (see `CODEOWNERS` / security team). The security lead is responsible for scheduling, scoping, and ensuring findings are triaged.

### Scope

Each engagement covers:

- **API** (`backend/`): authentication/authorization, input validation, SSRF protections, file upload handling, rate limiting, and dependency exposure.
- **Frontend application** (`frontend/`): auth flows, session handling, client-side input handling, and exposed configuration.
- **Out of scope:** third-party SaaS providers, physical security, and social engineering (unless explicitly agreed in the engagement letter).

### Findings Log

All findings are recorded in the quarterly findings log. Copy the template below into the tracking issue (or `docs/security/pen-test-findings.md`) for each engagement.

```markdown
## Penetration Test Findings — <YYYY-QN>

- **Vendor:** <vendor name>
- **Test window:** <start date> – <end date>
- **Scope:** API + Frontend
- **Report link:** <link to report>

| ID | Finding | Severity | Affected component | Remediation owner | Status | Target date |
|----|---------|----------|--------------------|-------------------|--------|-------------|
| PT-1 | <description> | Critical/High/Medium/Low | API / Frontend | <owner> | Open / In progress / Fixed / Accepted | <date> |

### Remediation SLA

- **Critical:** 7 days
- **High:** 30 days
- **Medium:** 90 days
- **Low:** next quarterly cycle

### Sign-off

- [ ] All Critical/High findings remediated or formally accepted
- [ ] Report and findings log archived
- [ ] Next quarter's test scheduled
```

### Process Notes

- Findings are tracked as issues labeled `security` and linked to the quarterly tracking issue.
- Accepted risks must be documented with rationale and an expiry date.
- Do not include exploit details or sensitive data in public issues; use the private security channel.

If a commit is blocked because a secret was detected, remove the secret from the staged changes (or rotate it if it was already pushed) and commit again. Do not bypass the hook with `--no-verify`.

```bash
cd backend
docker compose up -d
```

This sets `core.hooksPath` to `.githooks` so the `pre-commit` hook runs automatically on every commit. Make sure `gitleaks` is installed and available on your `PATH` (e.g. `brew install gitleaks` or download a release binary).

```bash
cd backend
docker compose up -d
```

Validate your local env files before starting anything:

```bash
make check-env
```

This checks `backend/.env` and `frontend/.env.local` for all required variables and prints a clear list of anything missing.

---

## 3. Contract development (Rust / Soroban)

The Soroban smart contract lives in `contracts/niffyinsure/`.

Domain terms that are easy to mix up — in particular **appeal** vs. **dispute**
vs. **escalation**, which have different triggering actors and different claim
status preconditions — are defined in [`docs/GLOSSARY.md`](docs/GLOSSARY.md).

### Setup

```bash
# Rust stable + wasm target (if not done in step 1)
rustup update stable
rustup target add wasm32-unknown-unknown

# Soroban CLI
cargo install --locked stellar-cli --features opt
```

### Run contract tests

```bash
cargo test --workspace --features testutils
```

### Build the WASM artifact

```bash
make wasm-release
# Output: artifacts/niffyinsure-<version>-<git-tag>.wasm
#         artifacts/niffyinsure-<version>-<git-tag>.wasm.sha256
```

### Lint and format

```bash
make fmt    # cargo fmt --check
make lint   # cargo clippy -D warnings
```

### Soroban ABI golden vectors

`backend/src/soroban/golden-vectors.json` records the exact ScVal encoding for every critical contract call. CI fails if the vectors drift.

Refresh after changing any contract function signature, argument builder, or enum variant:

```bash
cd backend
npm run refresh-vectors
git diff backend/src/soroban/golden-vectors.json   # review carefully
```

If the contract ABI changed, bump `_meta.contractSemver` in the JSON to match the new contract version. Commit the updated file — a second engineer must review any vector changes before merge.

### Fixing CI: `contract` job

| Failure | Fix |
|---|---|
| `cargo test` fails | Run `cargo test --workspace --features testutils` locally and fix the failing test |
| `cargo audit` fails | Run `cargo audit` and update or patch the flagged dependency |
| WASM build fails | Run `make build` and resolve the compiler error |

### Adding a new contract event variant

When you add a new `#[contractevent]` struct to `events.rs`:

1. Add the new event's `EventKey` to `backend/src/events/events.schema.ts` (`EventKey` union + `EVENT_PARSERS` entry + typed interface).
2. Add a decode test in `backend/src/events/events.test.ts` that constructs the raw payload and asserts `parseEvent` returns the correct typed result.
3. Update `docs/EVENT_DICTIONARY.md` with the new event's topic layout and payload schema.
4. If any field is **removed or its type changes**, bump `SCHEMA_VERSION` in `events.schema.ts` and add a new versioned parser entry — backward-compatible additions do not require a bump.

---

## 4. Backend development (NestJS)

The backend lives in `backend/`. It is a NestJS API backed by PostgreSQL (Prisma) and Redis.

### Setup

```bash
cd backend

# Copy and fill in env vars
cp .env.example .env
# Edit .env — at minimum set DATABASE_URL, REDIS_URL, JWT_SECRET, ADMIN_TOKEN,
# FRONTEND_ORIGINS, CAPTCHA_SECRET_KEY, IP_HASH_SALT.
# See backend/docs/environment-variables.md for the full reference.

npm ci
npx prisma generate
npx prisma migrate dev   # applies all migrations to your local DB
```

### Start the dev server

```bash
npm run start:dev
# API available at http://localhost:3000
# Swagger UI at http://localhost:3000/api
```

### Run unit tests

```bash
npm test
```

### Run E2E tests (requires Docker)

The E2E suite spins up real Postgres and Redis containers via Testcontainers — no `.env` needed for this.

```bash
npm run test:e2e
```

> If a test hangs, check Docker is running: `docker info`.

### Useful backend scripts

```bash
npm run env:example:generate   # regenerate .env.example from env.definitions.ts
npm run env:example:check      # verify .env.example is not drifted
npm run openapi:generate       # regenerate backend/openapi.json from DTOs
npm run openapi:check          # regenerate and fail if openapi.json is stale
npm run error-catalog:check    # verify error codes are consistent
```

### OpenAPI spec drift

If you modify a backend DTO (request/response body), the OpenAPI spec must be regenerated:

```bash
cd backend
npm run openapi:generate
git add openapi.json
cd ..
make generate-client   # sync the TypeScript client with the new spec
```

The `Backend CI` workflow regenerates the spec on every PR and fails if it differs from the committed `backend/openapi.json`. Always regenerate and commit the updated spec (and the regenerated frontend client) when DTOs change.

### Fixing CI: `unit-tests` job

| Failure | Fix |
|---|---|
| `npm test` fails | Run `npm test` locally and fix the failing test |
| `.env.example` drift | Run `npm run env:example:generate` and commit the updated file |
| OpenAPI spec drift | Run `npm run openapi:generate`, commit the updated `backend/openapi.json`, then run `make generate-client` from the repo root |
| `npm audit` high/critical | Update or patch the flagged dependency |

### Fixing CI: `address-normalization` job

| Failure | Fix |
|---|---|
| Denormalized addresses detected | Run `cd backend && npx ts-node -r tsconfig-paths/register src/scripts/normalize-addresses.ts` to normalize all addresses in the database, then verify the fix with `--dry-run` |

### Fixing CI: `migrations` job

| Failure | Fix |
|---|---|
| Pending migrations detected | Run `npx prisma migrate dev` locally, commit the new migration file |
| Migration lock file invalid | Do not edit `migration_lock.toml` manually — it is managed by Prisma |

### Database connection pooling (production)

In production, route the backend's PostgreSQL connections through **PgBouncer** in transaction pooling mode so many API instances can share a bounded set of database connections.

Recommended PgBouncer settings (`pgbouncer.ini`):

```ini
[databases]
niffyinsure = host=postgres port=5432 dbname=niffyinsure

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 20
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3
server_idle_timeout = 600
server_lifetime = 3600
```

Notes:

- Use `pool_mode = transaction`. Prisma does not support session-level features (e.g. `SET` session state, advisory locks held across statements) through a transaction pooler — avoid them in request paths.
- Point `DATABASE_URL` at PgBouncer (e.g. `postgresql://user:pass@pgbouncer:6432/niffyinsure?pgbouncer=true&connection_limit=1`). The `pgbouncer=true` flag disables prepared statements, which PgBouncer transaction mode does not support.
- Keep `connection_limit` low (1–5) per backend instance; PgBouncer multiplexes the real connections.

Optimal pool sizing:

- Size `default_pool_size` to roughly `(2 × CPU cores on the Postgres host) + effective_spindle_count`, capped by Postgres `max_connections` minus reserved superuser connections.
- Keep total PgBouncer server connections (`default_pool_size` + `reserve_pool_size`) comfortably below Postgres `max_connections` (leave ~10% headroom for migrations and admin tooling).
- For a typical 4-core Postgres host, `default_pool_size = 20` with `reserve_pool_size = 5` is a good starting point; monitor `pg_stat_activity` and PgBouncer `SHOW POOLS` and adjust.
- Set `max_client_conn` high enough for `backend_instances × connection_limit` plus headroom for migrations and admin sessions.

---

## 5. Frontend development (Next.js)

The frontend lives in `frontend/`. It is a Next.js 16 app using the App Router.

### Setup

```bash
cd frontend

# Copy and fill in env vars
cp .env.example .env.local
# At minimum set NEXT_PUBLIC_API_URL.
# See frontend/.env.example for all variables and their owners.

npm ci
```

### Start the dev server

```bash
npm run dev
# App available at http://localhost:3001
```

### Run unit tests

```bash
npm test
```

### Run Playwright E2E tests

```bash
npx playwright install --with-deps   # first time only
npm run test:e2e
```

### Run Storybook

```bash
npm run storybook
# Component explorer at http://localhost:6006
```

### Run accessibility checks

```bash
npm run build
npx playwright test tests/accessibility.spec.ts
```

### Regenerate OpenAPI types

Run this after the backend `openapi.json` changes:

```bash
make generate-client
# Commits: frontend/src/lib/api/generated/openapi.d
```

---

## 6. CI quality gates

Every PR must pass all required checks before merge. The full list lives in `.github/workflows/`. If a job fails, the tables in sections 3–5 tell you how to fix the common causes.

---

## 7. PR review process

- Keep PRs small and focused on a single issue.
- Reference the issue number in the PR title and body.
- A second engineer must review any change to contract ABI golden vectors, migrations, or security-sensitive cod

---

## 8. Production incident runbook

This runbook covers the top 10 most likely production incidents. For each incident, follow the steps in order. Always start by acknowledging the alert and posting a status update in the incident channel so responders and stakeholders know who is on point.

### General first response (all incidents)

1. Acknowledge the alert and claim incident command in the incident channel.
2. Post a brief status: what is affected, when it started, and who is investigating.
3. Check the dashboards and recent deploys (`git log`, CI/CD deploy history) for a likely trigger.
4. Mitigate first (rollback, feature flag, scale, failover), then investigate root cause.
5. Record a timeline and open a follow-up issue for the postmortem.

### 1. API is down or returning 5xx

1. Confirm the outage via health checks and the API error-rate dashboard.
2. Check the backend pod/container status and recent restarts (`kubectl get pods`, `docker compose ps`).
3. Inspect logs for crash loops, OOM kills, or unhandled exceptions.
4. If a recent deploy correlates with the outage, roll back to the last known-good release.
5. If the database or Redis is unreachable, follow incidents 2 and 3.
6. Verify recovery with synthetic checks and close the incident once error rates normalize.

### 2. Database unavailable or connection pool exhausted

1. Check PostgreSQL availability and connection count; look for long-running or idle-in-transaction queries.
2. Kill runaway queries and identify the offending service or endpoint.
3. If the pool is exhausted, restart the affected backend instances to release connections.
4. If the primary is unhealthy, promote the standby/failover and update `DATABASE_URL` if required.
5. Confirm migrations are not running unexpectedly and that disk space is available.
6. Verify writes and reads recover before closing the incident.

### 3. Redis unavailable or cache failures

1. Check Redis health and memory usage (`INFO memory`, eviction stats).
2. If memory is exhausted, identify large keys and expire or evict them safely.
3. Restart Redis if it is unresponsive; confirm the backend reconnects.
4. If rate limiting or sessions depend on Redis, monitor for auth and throttling errors until stable.
5. Verify cache-dependent endpoints recover and close the incident.

### 4. Elevated authentication or authorization failures

1. Check error rates for login, token refresh, and admin endpoints.
2. Verify `JWT_SECRET`, `ADMIN_TOKEN`, and related secrets have not changed or expired.
3. Check for clock skew between services that could invalidate tokens.
4. If a bad deploy changed auth logic, roll back immediately.
5. Review audit logs for suspicious activity and rotate credentials if compromise is suspected.
6. Confirm successful logins and admin access before closing.

### 5. Payment or claim-processing failures

1. Identify the failing stage (submission, validation, payout, or contract call).
2. Check backend logs and the Soroban/RPC status for contract call errors.
3. Verify the contract WASM version and golden vectors match the deployed contract.
4. If a contract or backend deploy caused the failure, roll back to the last known-good version.
5. Replay or retry failed jobs only after confirming idempotency.
6. Reconcile affected claims and notify affected users if payouts were delayed.

### 6. Smart contract / Soroban RPC errors

1. Check Soroban RPC availability and latency.
2. Confirm the deployed contract ID and WASM hash match the release artifact.
3. Inspect transaction failures for out-of-gas, auth, or simulation errors.
4. If RPC is degraded, fail over to a backup RPC endpoint if configured.
5. If a contract bug is confirmed, pause affected operations via the admin controls and prepare a fix.
6. Verify contract calls succeed before resuming normal operations.

### 7. Frontend outage or blank page

1. Check the frontend hosting/CDN status and recent deployments.
2. Verify `NEXT_PUBLIC_API_URL` and other build-time env vars are correct for the environment.
3. Inspect browser console and server logs for build or runtime errors.
4. If a recent deploy caused the issue, roll back to the previous deployment.
5. Purge the CDN cache if stale assets are being served.
6. Confirm key pages load and API calls succeed before closing.

### 8. High latency or degraded performance

1. Identify the slow endpoints via APM/tracing and database slow-query logs.
2. Check CPU, memory, and connection saturation on backend and database hosts.
3. Look for missing indexes, N+1 queries, or a traffic spike.
4. Scale horizontally if capacity is the bottleneck; add rate limits if abuse is suspected.
5. Roll back any recent deploy that correlates with the latency increase.
6. Confirm p95/p99 latency returns to baseline.

### 9. Secret leak or security incident

1. Treat the alert as confirmed until proven otherwise; restrict access to the incident channel.
2. Identify the leaked secret and rotate it immediately in the secret manager and all consumers.
3. Revoke compromised tokens/keys and invalidate sessions if applicable.
4. Review audit logs and access logs for misuse.
5. Remove the secret from git history if it was committed, and force-rotate anything exposed.
6. Document the timeline and complete a security postmortem.

### 10. Disk full or storage exhaustion

1. Check disk usage on database, Redis, and application hosts (`df -h`, `du -sh`).
2. Identify large logs, backups, or temp files and clean up safely.
3. Rotate or truncate logs and verify log rotation is configured.
4. Expand the volume if cleanup is insufficient.
5. Confirm the database and services are healthy after cleanup.
6. Add monitoring/alerting thresholds if the issue was not caught early.

### Recommended PgBouncer settings

| Setting | Value | Notes |
|---|---|---|
| `pool_mode` | `transaction` | Required for Prisma; do not use `session` mode in production |
| `max_client_conn` | `1000` | Upper bound on client (app) connections across all instances |
| `default_pool_size` | `20` | Server connections per `(user, database)` pool |
| `min_pool_size` | `5` | Warm connections kept ready to avoid cold-start latency |
| `reserve_pool_size` | `5` | Extra connections allowed when a pool is saturated |
| `reserve_pool_timeout` | `3` | Seconds a client waits before using the reserve pool |
| `server_idle_timeout` | `60` | Seconds before an idle server connection is closed |
| `server_lifetime` | `3600` | Seconds before a server connection is recycled |
| `client_idle_timeout` | `300` | Seconds before an idle client connection is closed |
| `query_wait_timeout` | `30` | Seconds a query may wait for a free server connection before failing |

> With `pool_mode = transaction`, session-level features (prepared statements, `SET` outside a transaction, advisory locks held across statements) are not preserved between transactions. Prisma is compatible with transaction pooling; avoid raw session-scoped SQL in application code.

After any incident, write a short post-incident review covering impact, root cause, timeline, and follow-up actions, and link it from the incident channel.

### Sizing pools for production

Size the pool from the database's connection limit and the number of backend instances:

```
server_connections_per_pool = min(default_pool_size, floor(postgres_max_connections * 0.8 / pool_count))
```

Guidance:

- Keep total PgBouncer server connections (`default_pool_size` × number of pools) at or below **80%** of Postgres `max_connections`, leaving headroom for migrations, admin sessions, and monitoring.
- Set `max_client_conn` to at least `backend_instances × prisma_connection_limit`, where `prisma_connection_limit` is the per-instance Prisma pool size (default `num_cpus * 2 + 1`).
- Example: 4 backend instances, Prisma pool of 10 each → `max_client_conn >= 40`; with Postgres `max_connections = 100`, `default_pool_size` should stay at or below `floor(100 * 0.8 / 1) = 80` (the recommended `20` leaves ample headroom).
- Scale `default_pool_size` up only after confirming Postgres CPU and `pg_stat_activity` wait events are healthy; scale backend instances horizontally before raising pool sizes.
- Set `query_wait_timeout` low enough that saturated pools fail fast instead of piling up requests, and alert on PgBouncer `pool_wait` metrics.

## 9. Partner API integration guide

This section walks partners through integrating with the NiffyInsure REST and GraphQL APIs.

### 9.1 Credentials and environment configuration

1. Request partner credentials from the NiffyInsure team. You will receive a `client_id` and `client_secret`.
2. Store credentials in environment variables — never commit them to source control:

```bash
export NIFFY_API_URL="https://api.niffyinsure.example"
export NIFFY_CLIENT_ID="your-client-id"
export NIFFY_CLIENT_SECRET="your-client-secret"
```

3. Exchange your credentials for a short-lived bearer token:

```bash
curl -X POST "$NIFFY_API_URL/auth/token" \
  -H "Content-Type: application/json" \
  -d '{"client_id":"'"$NIFFY_CLIENT_ID"'","client_secret":"'"$NIFFY_CLIENT_SECRET"'"}'
```

Response:

```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "Bearer",
  "expires_in": 3600
}
```

Send the token on every request as `Authorization: Bearer <access_token>`. Refresh it before `expires_in` elapses.

### 9.2 REST API integration

1. **Discover endpoints.** The OpenAPI spec is served at `$NIFFY_API_URL/api` (Swagger UI) and `$NIFFY_API_URL/openapi.json`.
2. **Create a policy.** Example request:

```bash
curl -X POST "$NIFFY_API_URL/policies" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"holder":"GABC...","coverage":"standard","premium":"100"}'
```

Example response (`201 Created`):

```json
{
  "id": "pol_123",
  "holder": "GABC...",
  "coverage": "standard",
  "premium": "100",
  "status": "active",
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

3. **Fetch a policy.** `GET $NIFFY_API_URL/policies/pol_123` returns the same shape.
4. **List policies.** `GET $NIFFY_API_URL/policies?limit=20&cursor=...` returns `{ "items": [...], "nextCursor": "..." }`.

### 9.3 GraphQL API integration

1. **Endpoint.** Send `POST` requests to `$NIFFY_API_URL/graphql` with `Content-Type: application/json` and the same `Authorization` header.
2. **Query example:**

```bash
curl -X POST "$NIFFY_API_URL/graphql" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"query { policy(id: \"pol_123\") { id holder status } }"}'
```

Response:

```json
{
  "data": {
    "policy": { "id": "pol_123", "holder": "GABC...", "status": "active" }
  }
}
```

3. **Mutation example:**

```graphql
mutation CreatePolicy($input: CreatePolicyInput!) {
  createPolicy(input: $input) { id status }
}
```

Pass variables in the request body under `"variables"`.

### 9.4 Error handling

- **REST:** Non-2xx responses return `{ "statusCode": 400, "message": "...", "error": "Bad Request" }`. Retry `429` and `5xx` responses with exponential backoff; do not retry `4xx` validation errors.
- **GraphQL:** Errors are returned in the top-level `errors` array alongside `data`:

```json
{
  "data": null,
  "errors": [{ "message": "Policy not found", "extensions": { "code": "NOT_FOUND" } }]
}
```

- **Auth failures (`401`):** Refresh the bearer token and retry once. If it still fails, re-check your credentials.
- **Rate limits (`429`):** Respect the `Retry-After` header before retrying.
- Log the request ID from response headers when contacting support.
