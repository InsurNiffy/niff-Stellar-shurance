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

## 8. Production incident runbook

Step-by-step response procedures for the ten most likely production incidents. When an incident is declared, assign an incident commander, open a shared incident channel, and record a timeline of actions taken.

### 1. API is down or returning 5xx errors

1. Check the health endpoint and recent deploy history to confirm the outage window.
2. Inspect backend logs and the `Backend CI` / deploy workflow for failed rollouts.
3. If a recent deploy is the cause, roll back to the last known-good release.
4. Verify database and Redis connectivity (`docker compose ps`, connection pool metrics).
5. Confirm recovery via the health endpoint and error-rate dashboards, then post a status update.

### 2. Database is unreachable or connection pool exhausted

1. Check PostgreSQL availability and active connection counts.
2. Identify long-running or runaway queries and terminate them if safe.
3. Restart the backend pods/processes to release leaked connections.
4. If migrations are implicated, verify `migration_lock.toml` and applied migration state.
5. Confirm connections recover and monitor pool saturation for 15 minutes.

### 3. Redis is down or evicting keys

1. Check Redis availability and memory usage.
2. Confirm whether eviction policy or maxmemory is causing key loss.
3. Restart Redis if unresponsive; restore from the latest snapshot if data loss is unacceptable.
4. Verify rate limiting, caching, and session features recover.

### 4. Elevated authentication or authorization failures

1. Check `JWT_SECRET`, `ADMIN_TOKEN`, and clock skew across services.
2. Review recent config or secret rotations.
3. Roll back the offending config change or re-issue tokens as needed.
4. Confirm login success rates return to baseline.

### 5. Contract call failures or Soroban RPC errors

1. Check Soroban RPC availability and network status.
2. Verify the deployed contract WASM hash matches the expected release artifact.
3. Inspect `backend/src/soroban/golden-vectors.json` drift and recent contract deploys.
4. If a bad contract deploy is the cause, follow the contract rollback procedure.
5. Confirm claim and policy transactions succeed end-to-end.

### 6. Event indexer lag or missed events

1. Check indexer cursor position against the latest ledger.
2. Inspect `backend/src/events/events.schema.ts` for schema/version mismatches.
3. Restart the indexer and replay from the last confirmed cursor.
4. Verify event counts and claim state reconcile with on-chain data.

### 7. Frontend outage or blank page

1. Check the frontend deploy status and CDN/hosting health.
2. Verify `NEXT_PUBLIC_API_URL` and other build-time env vars are set correctly.
3. Roll back to the previous frontend release if a bad build is suspected.
4. Confirm the app loads and key pages render in a smoke test.

### 8. Failed or stuck database migration

1. Identify the migration and whether it partially applied.
2. Do not edit `migration_lock.toml` manually.
3. If safe, roll back the migration and redeploy the previous release.
4. Otherwise, apply the corrective migration and verify schema state with `npx prisma migrate status`.
5. Confirm the backend starts cleanly against the corrected schema.

### 9. Secret leak or credential exposure

1. Rotate the exposed credential immediately (JWT secret, admin token, DB password, API key).
2. Remove the secret from the repository and purge it from history if already pushed.
3. Review access logs for misuse during the exposure window.
4. Confirm the gitleaks pre-commit hook is installed and CI secret scanning passes.

### 10. Disk, memory, or CPU saturation on a host

1. Identify the saturated resource and the top consuming processes/containers.
2. Scale out or restart the offending service.
3. Clear logs/temp files or expand storage if disk is full.
4. Confirm resource usage returns to normal and set an alert threshold if missing.

---

After any incident, write a short post-incident review covering impact, root cause, timeline, and follow-up actions, and link it from the incident channel.
