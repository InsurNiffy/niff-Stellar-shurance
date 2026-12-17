# Architecture Decision Records (ADRs)

This directory records the key architectural decisions made for this project.
Each ADR captures the context, the decision, and its consequences so future
contributors understand *why* the system is built the way it is.

## Format

Every ADR follows a consistent structure:

- **Title** — short, descriptive name
- **Status** — Proposed / Accepted / Deprecated / Superseded
- **Context** — the problem or forces at play
- **Decision** — the choice that was made
- **Consequences** — resulting trade-offs, benefits, and drawbacks

Records are numbered sequentially (`0001-...`, `0002-...`) and are immutable
once accepted. To change a decision, add a new ADR that supersedes the old one.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-use-stellar-for-payments.md) | Use Stellar for payment settlement | Accepted |
| [0002](0002-use-nestjs-for-backend.md) | Use NestJS as the backend framework | Accepted |
| [0003](0003-use-prisma-for-data-access.md) | Use Prisma as the ORM / data access layer | Accepted |
| [0004](0004-use-postgresql-as-primary-database.md) | Use PostgreSQL as the primary database | Accepted |

## Adding a new ADR

1. Copy the structure of an existing record.
2. Use the next sequential number in the filename.
3. Set the status to `Proposed` until reviewed.
4. Add a row to the index table above.
