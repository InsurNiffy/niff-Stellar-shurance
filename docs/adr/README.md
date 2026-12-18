# Architecture Decision Records (ADRs)

This directory records the key architectural decisions made for this project.
Each ADR captures the context, the decision, and its consequences so future
contributors understand *why* the system is built the way it is.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](./0001-use-stellar.md) | Use Stellar for the blockchain layer | Accepted |
| [0002](./0002-use-nestjs.md) | Use NestJS as the backend framework | Accepted |
| [0003](./0003-use-prisma.md) | Use Prisma as the ORM | Accepted |
| [0004](./0004-modular-monorepo-structure.md) | Modular monorepo structure | Accepted |
| [0005](./0005-api-versioning-and-validation.md) | API versioning and request validation | Accepted |

## What is an ADR?

An Architecture Decision Record is a short document describing a significant
decision, the forces at play, and the resulting trade-offs. ADRs are immutable:
when a decision changes, a new ADR supersedes the old one rather than editing
history.

## Format

Each ADR follows this structure:

- **Title** — short noun phrase
- **Status** — Proposed, Accepted, Deprecated, or Superseded by ADR-XXXX
- **Context** — the problem and constraints that motivated the decision
- **Decision** — what we chose to do
- **Consequences** — the resulting benefits, costs, and follow-ups

## Adding a new ADR

1. Copy the next sequential number (e.g. `0006-...`).
2. Use the format above.
3. Add a row to the index table in this README.

---

## ADR 0001: Use Stellar for the blockchain layer

**Status:** Accepted

**Context**

The platform needs a blockchain layer for payments and asset transfers. We
require fast finality, low transaction fees, a mature SDK, and support for
custom assets and smart contracts.

**Decision**

We use [Stellar](https://stellar.org) as the blockchain layer, interacting via
the official Stellar SDK.

**Consequences**

- Fast (~5s) and low-cost transactions make micro-payments viable.
- Built-in support for custom assets and the Soroban smart-contract platform.
- Strong JavaScript/TypeScript SDK ecosystem.
- Trade-off: smaller ecosystem than Ethereum; team must learn Stellar-specific
  concepts (accounts, trustlines, sequence numbers).

---

## ADR 0002: Use NestJS as the backend framework

**Status:** Accepted

**Context**

We need a structured, testable Node.js backend that scales across a growing
team and supports modular boundaries, dependency injection, and first-class
TypeScript.

**Decision**

We use [NestJS](https://nestjs.com) as the backend framework.

**Consequences**

- Opinionated module/controller/service structure keeps the codebase consistent.
- Built-in dependency injection improves testability and decoupling.
- First-class TypeScript support and a rich ecosystem (guards, interceptors,
  pipes, schedulers).
- Trade-off: more boilerplate than a minimal framework; a learning curve for
  contributors unfamiliar with Angular-style patterns.

---

## ADR 0003: Use Prisma as the ORM

**Status:** Accepted

**Context**

We need type-safe database access, a clear schema as the source of truth, and
reliable migrations across environments.

**Decision**

We use [Prisma](https://www.prisma.io) as the ORM and migration tool.

**Consequences**

- Generated, fully typed client reduces runtime data-access bugs.
- Declarative schema and versioned migrations keep environments in sync.
- Strong tooling (Prisma Studio, introspection) speeds up development.
- Trade-off: generated client adds a build step; complex queries may require
  raw SQL escape hatches.

---

## ADR 0004: Modular monorepo structure

**Status:** Accepted

**Context**

Frontend, backend, and shared code need to evolve together while keeping clear
boundaries and a single source of truth for shared types.

**Decision**

We organize the project as a monorepo with separate packages/apps for the
backend, frontend, and shared modules.

**Consequences**

- Shared types and utilities live in one place, avoiding drift.
- Atomic changes across packages in a single PR.
- Trade-off: requires workspace tooling and disciplined package boundaries.

---

## ADR 0005: API versioning and request validation

**Status:** Accepted

**Context**

Clients depend on stable APIs, and untrusted input must be validated at the
boundary to protect the system.

**Decision**

We version the API and validate all incoming requests using schema-based
validation (DTOs with validation pipes).

**Consequences**

- Breaking changes can be introduced without disrupting existing clients.
- Invalid input is rejected early with clear error messages.
- Trade-off: DTOs must be kept in sync with the domain model.
