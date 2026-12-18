# Event Dictionary

This document is the canonical registry of every event emitted by the NiffyInsure
contracts. It is validated in CI: the `event-dictionary` job parses this file and
cross-references it against every `#[contractevent]` struct in
`contracts/niffyinsure/src/events.rs`. If any contract event is missing from the
tables below, CI fails and prints a diff of the undocumented events.

## How the validator works

- Every `#[contractevent]` struct in `contracts/niffyinsure/src/events.rs` must
  have a matching row in one of the tables below.
- The match key is the **event name** (the struct name, e.g. `PolicyIssued`),
  written in the first column of each table.
- Rows are matched case-insensitively against the struct name; the validator
  normalises `PolicyIssued`, `policy_issued`, and `policy-issued` to the same key.
- Adding a new `#[contractevent]` struct without a corresponding row here will
  fail CI with a diff listing the undocumented event(s).

## Event entries

| Event | Topic | Emitted by | Description |
| --- | --- | --- | --- |
| `PolicyIssued` | `policy` | `issue_policy` | A new policy has been issued for a holder. |
| `PolicyRenewed` | `policy` | `renew_policy` | An existing policy has been renewed for a new term. |
| `PolicyCancelled` | `policy` | `cancel_policy` | A policy has been cancelled by the holder or admin. |
| `ClaimFiled` | `claim` | `file_claim` | A claim has been filed against a policy. Payload carries the claim id, policy id, amount, deductible, and the SHA-256 hashes of the submitted evidence entries. |
| `ClaimApproved` | `claim` | `approve_claim` | A filed claim has been approved for payout. |
| `ClaimRejected` | `claim` | `reject_claim` | A filed claim has been rejected. |
| `ClaimPaid` | `claim` | `pay_claim` | An approved claim has been paid out. |
| `PremiumPaid` | `premium` | `pay_premium` | A premium payment has been recorded. |
| `GovernanceProposalCreated` | `governance` | `propose` | A new governance proposal has been created. |
| `GovernanceProposalExecuted` | `governance` | `execute` | A governance proposal has been executed. |
| `OraclePriceUpdated` | `oracle` | `update_price` | The oracle price feed has been updated. |

> Keep this table in sync with `contracts/niffyinsure/src/events.rs`. The CI
> validator is the source of truth for completeness; this table is the source
> of truth for documentation.

## Partner API integration guide

This section is a step-by-step guide for partners integrating with the NiffyInsure
REST and GraphQL APIs. It is documentation-only and does not change API behavior,
schemas, or runtime code.

### 1. Obtain credentials and base URLs

1. Request partner API credentials (client id and secret) from the NiffyInsure
   partner onboarding team.
2. Confirm the base URLs for your environment:
   - REST: `https://api.niffyinsure.example/v1`
   - GraphQL: `https://api.niffyinsure.example/graphql`
3. Store credentials in a secret manager; never commit them to source control.

### 2. Authenticate requests

1. Exchange your client credentials for a short-lived access token using the
   token endpoint.
2. Send the token on every request as `Authorization: Bearer <token>`.
3. Refresh the token before it expires and handle `401` responses by
   re-authenticating once before failing the request.

### 3. Integrate with the REST API

1. List policies with `GET /policies` and filter by holder or status using query
   parameters.
2. Create or renew a policy with `POST /policies` and `POST /policies/{id}/renew`,
   sending JSON bodies that match the documented request schema.
3. File a claim with `POST /policies/{id}/claims`, including the evidence hashes
   described in the `ClaimFiled` event entry above.
4. Poll or subscribe to claim status via `GET /claims/{id}` and handle the
   `ClaimApproved`, `ClaimRejected`, and `ClaimPaid` transitions.
5. Respect rate limits and retry idempotent `GET` requests with exponential
   backoff on `429` and `5xx` responses.

### 4. Integrate with the GraphQL API

1. Send `POST` requests to the GraphQL endpoint with a JSON body containing
   `query` and optional `variables`.
2. Fetch policies and claims in a single round trip by selecting only the fields
   your integration needs.
3. Use variables for all dynamic inputs instead of string interpolation.
4. Inspect the `errors` array in every response; a `200` status can still carry
   GraphQL-level errors.
5. Use pagination arguments (`first`, `after`) for list fields and handle
   `hasNextPage`/`endCursor` in your sync loop.

### 5. Handle events and webhooks

1. Map contract events from the Event entries table above to your internal
   state machine (for example, `PolicyIssued` -> active policy).
2. Deduplicate events by their transaction hash and event index.
3. Treat event delivery as at-least-once and make handlers idempotent.

### 6. Test before going live

1. Exercise the full policy -> claim -> payout flow against the sandbox
   environment for both REST and GraphQL.
2. Verify error handling for `400`, `401`, `403`, `404`, `429`, and `5xx`.
3. Confirm token refresh, retry, and pagination behavior under load.
4. Contact the partner onboarding team to promote credentials to production.
