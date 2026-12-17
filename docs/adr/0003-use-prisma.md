# ADR 0003: Use Prisma as the ORM

- **Status:** Accepted
- **Date:** 2024-01-01
- **Deciders:** Core team

## Context

The backend needs a type-safe way to model the database schema, run migrations, and query data from NestJS services. Hand-written SQL and ad-hoc query builders increase the risk of type mismatches, drift between the schema and application code, and inconsistent migration handling across environments.

We evaluated several options:

- **Raw SQL / query builders (e.g. Knex):** flexible but no end-to-end type safety and more boilerplate.
- **TypeORM:** mature and popular in the NestJS ecosystem, but decorator-heavy entities and weaker generated types.
- **Prisma:** schema-first modeling, generated strongly-typed client, first-class migrations, and a declarative schema file that is easy to review.

## Decision

We will use **Prisma** as the ORM for the backend.

- The database schema is defined in `schema.prisma` as the single source of truth.
- Migrations are managed with `prisma migrate` and committed to the repository.
- Application code accesses the database through the generated, type-safe Prisma client, typically wrapped in NestJS services/providers.

## Consequences

### Positive

- End-to-end type safety between the schema and application code catches many errors at compile time.
- The declarative schema is easy to review in pull requests and keeps the data model explicit.
- Built-in migration tooling provides a consistent workflow across local, CI, and production environments.
- Generated client reduces boilerplate for common CRUD operations.

### Negative

- The generated client must be regenerated whenever the schema changes, adding a build step.
- Complex queries or advanced SQL features may require `$queryRaw` and lose some type safety.
- Prisma introduces a layer of abstraction that the team must learn and keep up to date.

### Neutral

- Database access is centralized behind NestJS services, so the ORM choice is isolated from controllers and other layers.
