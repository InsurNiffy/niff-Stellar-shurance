# Event Dictionary

This document lists the domain events emitted by the backend and consumed by downstream services.

## Policies

| Event | Payload | Description |
| --- | --- | --- |
| `policy.created` | `{ policyId, holder, premium, currency }` | Emitted when a new policy is created. |
| `policy.updated` | `{ policyId, changes }` | Emitted when a policy is modified. |
| `policy.cancelled` | `{ policyId, reason }` | Emitted when a policy is cancelled. |

## GDPR / Right to Erasure

| Event | Payload | Description |
| --- | --- | --- |
| `erasure.requested` | `{ requestId, subjectId, requestedBy, requestedAt }` | Emitted when a data subject submits a right-to-erasure request. |
| `erasure.soft_deleted` | `{ requestId, subjectId, affectedRecords, deletedAt }` | Emitted after affected records are soft-deleted (marked deleted, retained for audit). |
| `erasure.anonymized` | `{ requestId, subjectId, anonymizedFields, anonymizedAt }` | Emitted after personally identifiable fields are anonymized. |
| `erasure.completed` | `{ requestId, subjectId, completedAt }` | Emitted when the erasure pipeline finishes successfully. |
| `erasure.failed` | `{ requestId, subjectId, error, failedAt }` | Emitted when the erasure pipeline fails and requires retry/manual review. |

## Contract Events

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

## Partner webhook delivery

Partners can register webhook endpoints for policy and claim lifecycle events.
Webhook notifications are delivered when the following events occur:

- **Policy lifecycle:** `PolicyIssued`, `PolicyRenewed`, `PolicyCancelled`
- **Claim lifecycle:** `ClaimFiled`, `ClaimApproved`, `ClaimRejected`, `ClaimPaid`

> Keep this table in sync with `contracts/niffyinsure/src/events.rs`. The CI
> validator is the source of truth for completeness; this table is the source
> of truth for documentation.

## Partner API Integration Guide

This section is a step-by-step guide for partners integrating with the NiffyInsure
REST and GraphQL APIs. It covers credential setup, environment configuration,
concrete request/response examples, and error handling.

### 1. Obtain credentials

1. Request a partner API key from the NiffyInsure partner portal.
2. Store the key in your secret manager; never commit it to source control.
3. For GraphQL, use the same API key as a bearer token.

### 2. Configure the environment

Set the following environment variables in your deployment:

```bash
export NIFFY_API_BASE_URL="https://api.niffyinsure.example"
export NIFFY_GRAPHQL_URL="https://api.niffyinsure.example/graphql"
export NIFFY_API_KEY="<your-partner-api-key>"
```

Use a separate key per environment (sandbox vs. production).

### 3. Authenticate requests

All REST and GraphQL requests must include the API key in the
`Authorization` header:

```http
Authorization: Bearer <your-partner-api-key>
Content-Type: application/json
```

### 4. REST API integration

#### 4.1 List policies

```http
GET /v1/policies?holder=<holder-address>
Authorization: Bearer <your-partner-api-key>
```

Example response:

```json
{
  "data": [
    {
      "id": "pol_123",
      "holder": "GABC...",
      "status": "active",
      "premium": "1000000"
    }
  ],
  "next_cursor": null
}
```

#### 4.2 File a claim

```http
POST /v1/claims
Authorization: Bearer <your-partner-api-key>
Content-Type: application/json

{
  "policy_id": "pol_123",
  "amount": "500000",
  "evidence": ["sha256:abc123..."]
}
```

Example response:

```json
{
  "id": "clm_456",
  "policy_id": "pol_123",
  "status": "filed",
  "amount": "500000"
}
```

### 5. GraphQL API integration

Send a `POST` request to `NIFFY_GRAPHQL_URL` with a JSON body containing
`query` and optional `variables`.

#### 5.1 Query a policy

```graphql
query GetPolicy($id: ID!) {
  policy(id: $id) {
    id
    holder
    status
    premium
  }
}
```

Request body:

```json
{
  "query": "query GetPolicy($id: ID!) { policy(id: $id) { id holder status premium } }",
  "variables": { "id": "pol_123" }
}
```

Example response:

```json
{
  "data": {
    "policy": {
      "id": "pol_123",
      "holder": "GABC...",
      "status": "active",
      "premium": "1000000"
    }
  }
}
```

#### 5.2 File a claim mutation

```graphql
mutation FileClaim($input: FileClaimInput!) {
  fileClaim(input: $input) {
    id
    status
    amount
  }
}
```

Request body:

```json
{
  "query": "mutation FileClaim($input: FileClaimInput!) { fileClaim(input: $input) { id status amount } }",
  "variables": {
    "input": {
      "policyId": "pol_123",
      "amount": "500000",
      "evidence": ["sha256:abc123..."]
    }
  }
}
```

### 6. Error handling

REST errors use standard HTTP status codes and a JSON body:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "policy_id is required",
    "request_id": "req_789"
  }
}
```

GraphQL errors are returned in the `errors` array alongside `data`:

```json
{
  "data": null,
  "errors": [
    {
      "message": "Policy not found",
      "extensions": { "code": "NOT_FOUND" }
    }
  ]
}
```

Guidance:

- Retry `429` and `5xx` responses with exponential backoff and jitter.
- Do not retry `4xx` validation errors; fix the request payload instead.
- Log the `request_id` from REST errors and the `extensions.code` from GraphQL
  errors when contacting partner support.
- Treat `401`/`403` as credential or permission issues and verify the API key
  and environment configuration before retrying.

### 7. Handle events and webhooks

1. Map contract events from the Event entries table above to your internal
   state machine (for example, `PolicyIssued` -> active policy).
2. Deduplicate events by their transaction hash and event index.
3. Treat event delivery as at-least-once and make handlers idempotent.

### 8. Test before going live

1. Exercise the full policy -> claim -> payout flow against the sandbox
   environment for both REST and GraphQL.
2. Verify error handling for `400`, `401`, `403`, `404`, `429`, and `5xx`.
3. Confirm token refresh, retry, and pagination behavior under load.
4. Contact the partner onboarding team to promote credentials to production.
