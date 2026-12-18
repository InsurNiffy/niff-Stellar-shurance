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
