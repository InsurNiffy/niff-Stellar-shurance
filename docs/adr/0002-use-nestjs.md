# ADR 0002: Use NestJS for the Backend Framework

- Status: Accepted
- Date: 2024-01-01

## Context

The backend needs a structured, maintainable framework for building APIs and
services. The team values TypeScript support, modular architecture, and
built-in patterns for dependency injection, validation, and testing.

## Decision

We will use **NestJS** as the backend application framework.

## Rationale

- **TypeScript-first**: NestJS is built with and for TypeScript, providing strong
  typing across controllers, services, and modules.
- **Modular architecture**: Modules, providers, and dependency injection
  encourage clear separation of concerns and testability.
- **Built-in conventions**: Guards, interceptors, pipes, and validation support
  reduce boilerplate and enforce consistent patterns.
- **Ecosystem**: Broad support for common integrations (e.g., Prisma,
  configuration, health checks) and an active community.

## Consequences

- The codebase will follow NestJS module/provider conventions.
- Developers should be familiar with dependency injection and decorators.
- Framework upgrades should be tracked as part of regular maintenance.

## Alternatives Considered

- **Express**: Minimal and flexible, but requires assembling structure and
  conventions manually.
- **Fastify**: Fast and modern, but less opinionated structure out of the box.
