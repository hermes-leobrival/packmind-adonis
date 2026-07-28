# ADR 0001: AdonisJS Modular Monolith

- Status: Proposed
- Date: 2026-07-28

## Context

Packmind is currently an Nx monorepo with NestJS, TypeORM, PostgreSQL, Redis, BullMQ, React and a standalone CLI. Business logic is already organized around hexagonal packages, but composition relies on a custom Hexa registry, manual factories and large orchestration adapters. Several durable workflows emit in-memory events without an explicit transactional outbox.

The reimplementation requires flexibility through Adonis IoC, modular-monolith deployment, hexagonal boundaries, DDD and strict TDD while preserving public API, frontend, CLI and data behavior.

## Decision

Build one AdonisJS modular monolith with one service provider per bounded context. Use abstract classes as runtime IoC tokens. Keep domain and application code framework-independent. Bind all concrete persistence and external adapters in providers. Use explicit transaction and outbox ports for durable state changes. Inter-module dependencies go through small public application contracts or versioned integration events.

Do not recreate HexaRegistry, use a service locator, instantiate use cases in controllers/adapters, or expose Lucid models across modules.

Migrate incrementally through capability routing and a single write owner per capability. Start with characterization tests and a Standard read/create/version vertical slice.

## Consequences

Positive:

- Adonis IoC becomes the single, inspectable composition root.
- Adapters can be swapped without domain changes.
- Transaction and delivery semantics become explicit.
- Module boundaries can be enforced automatically.
- The frontend and CLI can remain stable during migration.

Negative:

- Initial characterization and adapter contract work is substantial.
- Lucid mapping requires explicit domain/persistence mappers.
- Two runtimes coexist temporarily.
- Teams must resist creating a large shared kernel or ceremonial micro-modules.
- At-least-once integration events require idempotent consumers.

## Alternatives rejected

Big-bang rewrite: unacceptable regression and cutover risk.

Mechanical NestJS-to-Adonis translation: preserves current coupling and misses the IoC/transaction objective.

Microservices first: adds distributed failure modes before domain boundaries and contracts are proven.

Keep a custom Hexa registry inside Adonis: duplicates the framework container and turns flexibility into hidden runtime indirection.

## Validation

The decision is validated only when the first vertical slice demonstrates:

- Pure domain tests.
- Application tests with in-memory ports.
- Reusable persistence contract tests against PostgreSQL.
- Japa functional compatibility tests.
- Container replacement of at least one adapter.
- Transactional state plus outbox event.
- Architecture tests rejecting forbidden imports.
- Shadow comparison against the existing runtime.
