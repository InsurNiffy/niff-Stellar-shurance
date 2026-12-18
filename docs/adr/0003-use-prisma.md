# ADR 0003: Use Prisma as the ORM

- Status: Accepted
- Date: 2024-01-01

## Context

The application needs a reliable way to model data, run migrations, and query
the database with type safety. The team wants a productive developer experience
and clear schema management.

## Decision

We will use **Prisma** as the ORM and database toolkit.

## Rationale

- **Type safety**: Prisma generates a typed client from the schema, catching
  query mistakes at compile time.
- **Declarative schema and migrations**: A single schema file defines models,
  and Prisma Migrate manages versioned migrations.
- **Developer experience**: Prisma Studio and clear error messages speed up
  development and debugging.
- **Integration**: Works well with NestJS through a dedicated service/provider.

## Consequences

- Database changes must go through the Prisma schema and migrations.
- The generated client must be regenerated after schema changes.
- Complex queries may occasionally require raw SQL via Prisma's escape hatch.

## Alternatives Considered

- **TypeORM**: Mature, but less type-safe and more configuration-heavy.
- **Raw SQL / query builders**: Maximum control, but more manual work and less
  type safety.
