# Contributing

## Git hooks (secret scanning)

This repository ships a Git pre-commit hook that runs [gitleaks](https://github.com/gitleaks/gitleaks) against staged changes to prevent committing secrets. The rules live in `.gitleaks.toml`.

Install the hooks once after cloning:

```sh
make install-hooks
```

This sets `core.hooksPath` to `.githooks` so the `pre-commit` hook runs automatically on every commit. Make sure `gitleaks` is installed and available on your `PATH` (e.g. `brew install gitleaks` or download a release binary).

If a commit is blocked because a secret was detected, remove the secret from the staged changes (or rotate it if it was already pushed) and commit again. Do not bypass the hook with `--no-verify`.

```bash
cd backend
docker compose up -d
```

Val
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

## 8. Production database connection pooling (PgBouncer)

In production the backend connects to PostgreSQL through **PgBouncer** so that many API instances can share a bounded number of real Postgres connections. Application code should keep using the normal `DATABASE_URL`; only the PgBouncer endpoint changes.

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
