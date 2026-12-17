# ADR 0002: Use NestJS as the Backend Framework

## Status

Accepted

## Context

The backend needs to expose a REST API for the Stellar integration, handle authentication, validation, and background jobs, and remain maintainable as the codebase grows. The team wanted a framework with strong TypeScript support, a clear module structure, and built-in patterns for dependency injection, guards, and interceptors.

## Decision

We use [NestJS](https://nestjs.com/) as the backend application framework.

Key reasons:

- First-class TypeScript support and decorator-based, modular architecture.
- Built-in dependency injection, guards, pipes, and interceptors that keep cross-cutting concerns (auth, validation, logging) consistent.
- Strong ecosystem integration with Prisma, Swagger/OpenAPI, and testing utilities.
- Clear separation of controllers, services, and modules, which maps well to our domain boundaries.

## Consequences

- Positive: consistent structure across modules, easier onboarding, and reusable patterns for validation and authorization.
- Positive: straightforward integration with Prisma and OpenAPI documentation.
- Negative: additional framework abstractions and boilerplate compared to a minimal Express setup.
- Negative: the team must stay familiar with NestJS conventions (modules, providers, decorators).
