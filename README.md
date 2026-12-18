# Project

## On-Chain Policy Expiry Enforcement

Policy value is represented on-chain using Stellar claimable balances. When a policy is created, its value is locked into a claimable balance whose `claimable_until` predicate is set to the policy's end date. This ensures the value auto-expires on-chain at policy expiry, enforced at the Stellar ledger/contract layer rather than relying solely on backend or UI logic.

- Claimable balance creation sets the expiry predicate to the policy end date.
- Expiry is enforced on-chain by Stellar's claimable balance predicates.
- Backend and UI only reflect on-chain state; they do not enforce expiry.

## Partner API Integration Guide

This guide walks partners through integrating with the REST and GraphQL APIs.

### 1. Obtain API credentials

Request partner credentials from the project maintainers. Store the API key/token securely and never commit it to source control. Send it with every request in the `Authorization` header (for example, `Authorization: Bearer <token>`).

### 2. Configure your base URL

Use the environment-specific base URL provided to you (for example, `https://api.example.com`). All REST endpoints are served under `/api`, and the GraphQL endpoint is available at `/graphql`.

### 3. Integrate with the REST API

1. **Authenticate** — include your `Authorization` header on every request.
2. **Discover resources** — use the documented REST endpoints (for example, policies and claims) to list and retrieve records.
3. **Create or update records** — send JSON request bodies with `Content-Type: application/json`.
4. **Handle responses** — check the HTTP status code and parse the JSON body. Treat `4xx` responses as client errors (invalid input, missing auth) and `5xx` responses as transient server errors to retry with backoff.
5. **Paginate** — when listing collections, follow the pagination parameters returned by the API.

Example request:

```bash
curl -X GET "https://api.example.com/api/policies" \
  -H "Authorization: Bearer <token>" \
  -H "Accept: application/json"
```

### 4. Integrate with the GraphQL API

1. **Send queries to `/graphql`** — use `POST` with `Content-Type: application/json` and a JSON body containing `query` and optional `variables`.
2. **Authenticate** — include the same `Authorization` header used for REST.
3. **Request only the fields you need** — GraphQL returns exactly the fields selected in your query.
4. **Use variables** — pass dynamic values via `variables` rather than string interpolation.
5. **Handle errors** — inspect the top-level `errors` array in the response in addition to the HTTP status code.

Example request:

```bash
curl -X POST "https://api.example.com/graphql" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"query":"query { policies { id status } }"}'
```

### 5. Test in a non-production environment

Validate your integration against a staging or sandbox environment before pointing at production. Confirm authentication, error handling, and pagination behavior.

### 6. Go live

Switch to production credentials and base URL, monitor your integration for errors, and contact the maintainers if you encounter unexpected responses.
