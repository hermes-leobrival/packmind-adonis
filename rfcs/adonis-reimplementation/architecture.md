# Target Architecture

## Architecture decision

Use one AdonisJS application as a modular monolith. Each bounded context owns its domain, application services, adapters, persistence schema, HTTP presentation and service provider. The Adonis IoC container is the only composition root.

The existing `HexaRegistry`, manual factories and broad adapters are migration sources, not target patterns.

## Dependency rule

```text
domain         -> TypeScript only
application    -> domain
infrastructure -> application + domain + Adonis/Lucid/external SDKs
presentation   -> application + Adonis
a different module -> public contract only
```

Forbidden dependencies:

- Domain code importing Adonis, Lucid, Redis, BullMQ or HTTP types.
- Application code importing concrete repositories or SDKs.
- One module reading another module's Lucid model or table directly.
- Controllers creating use cases or choosing business workflows.
- Use cases resolving dependencies from the container.
- A global `types` or `node-utils` package accumulating business contracts.

## Suggested module layout

```text
app/
  modules/
    identity/
    spaces/
    playbook/
    governance/
    distribution/
    rendering/
    source_control/
    quality/
    marketplace/
    platform/

app/modules/playbook/
  domain/
    aggregates/
    entities/
    value_objects/
    events/
    errors/
    services/
  application/
    commands/
    queries/
    dto/
    ports/
      inbound/
      outbound/
  infrastructure/
    persistence/lucid/
      models/
      mappers/
      repositories/
    events/
  presentation/
    http/
      controllers/
      validators/
      presenters/
    ace/
    jobs/
  playbook_provider.ts
  public.ts
```

## IoC rules

Ports that need runtime resolution are abstract classes, not TypeScript-only interfaces.

```ts
export abstract class ArtifactRepository {
  abstract findById(id: ArtifactId): Promise<Artifact | null>
  abstract save(artifact: Artifact): Promise<void>
}

export abstract class CreateStandard {
  abstract execute(command: CreateStandardCommand): Promise<CreateStandardResult>
}
```

Every module registers bindings in its Adonis service provider declared in `adonisrc.ts`.

```ts
export default class PlaybookProvider {
  constructor(protected app: ApplicationService) {}

  register() {
    const container = this.app.container
    container.bind(ArtifactRepository, async (resolver) => {
      return resolver.make(LucidArtifactRepository)
    })
    container.bind(CreateStandard, async (resolver) => {
      return resolver.make(CreateStandardHandler)
    })
  }
}
```

Use constructor injection with `@inject()` in application and infrastructure classes. Use `bind` for transaction-scoped objects and `singleton` only for stateless services or safely shared clients. Required adapters fail at boot when not configured. Tests replace adapters with container swaps; production code does not branch on test mode.

OSS and future commercial variants are composed with providers or configuration-selected bindings. Edition checks must not leak through domain code.

## Module communication

Synchronous communication uses a small public application facade or a consumer-defined port. Modules exchange identifiers and purpose-built DTOs, never foreign aggregates or persistence models.

Durable asynchronous communication uses versioned integration events:

```text
playbook.artifact.version_published.v1
distribution.requested.v1
distribution.completed.v1
governance.proposal.accepted.v1
```

A shared kernel is limited to stable identifiers and infrastructure-neutral primitives such as `ActorId`, `OrganizationId`, `SpaceId`, `ArtifactId`, `Clock` and `UuidGenerator`.

## Transactions and outbox

A command that updates more than one record runs inside an application-owned transaction through `TransactionManager`. Lucid transaction objects never cross the infrastructure boundary.

Within one database transaction:

1. Load aggregates through transaction-bound repositories.
2. Check invariants and authorization.
3. Persist state.
4. Convert committed domain events to versioned integration events.
5. Append those events to `integration_outbox`.
6. Commit.

An outbox dispatcher claims rows with `FOR UPDATE SKIP LOCKED`, publishes at least once, and records attempts, next retry, completion or dead-letter state. Consumers use an inbox or stable idempotency key.

Do not hold a database transaction open during Git, LLM, SMTP or other network operations.

## Distribution workflow

Replace the oversized publication orchestration with explicit steps:

1. `PlanDistribution` validates actor, target, package membership and requested modes.
2. `SnapshotArtifacts` records exact immutable artifact versions.
3. Commit a `DistributionRequest` and `distribution.requested.v1` outbox event.
4. `RenderDistribution` deterministically creates a file-set plan.
5. `PublishToRepository` invokes the selected source-control adapter outside long transactions.
6. `RecordDistributionResult` commits the remote reference and distributed versions.
7. Publish progress/completion integration events for SSE projections.

Suggested idempotency scope: organization + target + distribution request + renderer version.

Failed remote publication retains an auditable request and retry state. If publication succeeds but the final state write fails, retry must reconcile the remote commit before creating another commit.

## Presentation composition

HTTP flow:

```text
route -> authentication/tenant middleware -> VineJS validator -> controller
      -> command/query port -> presenter
```

Controllers are thin. A centralized exception handler maps typed domain/application errors to the legacy HTTP contract. Compatibility aliases such as Recipes/Commands are explicit and time-bounded.

Ace commands provide server operations and call the same input ports as HTTP controllers. The distributed Packmind CLI remains an independent API consumer and does not embed Adonis.

Job handlers deserialize a versioned message, resolve one input port, execute it and report a durable outcome. Queue technology sits behind `JobDispatcher`; BullMQ, inline and in-memory adapters share contract tests. HTTP and worker entrypoints boot the same module graph with different process roles.

## Persistence

Lucid models are persistence records, not DDD entities. Explicit mappers convert between models and aggregates.

Migration approach:

1. Run all current TypeORM migrations on PostgreSQL to produce a canonical final schema.
2. Export structure, constraints, indexes and representative anonymized fixtures.
3. Create a Lucid baseline that matches the canonical schema exactly unless an intentional delta has a data migration.
4. Run repository contract tests against both in-memory and PostgreSQL implementations.
5. Rehearse upgrade and rollback on realistic anonymized dumps.
6. Keep one write owner per capability; avoid permanent dual writes.

Tenant scope is mandatory in repository method signatures. Database constraints and indexes reinforce, but do not replace, application policies.

## Testing architecture

1. Domain tests: pure aggregates, value objects, policies and invariants.
2. Application tests: in-memory ports, authorization, events, idempotence and errors.
3. Adapter contract tests: reusable suites for memory/Lucid, Git providers, queues and LLM gateways.
4. Integration tests: PostgreSQL, Redis, BullMQ, outbox concurrency and tenant isolation.
5. Japa functional tests: HTTP validation, auth, serialization and errors.
6. Playwright: only critical end-to-end journeys.
7. Golden tests: deterministic rendering for every coding-agent format.
8. Architecture tests: import boundaries, cycles and public module API enforcement.

Strict sequence for every behavior: Gherkin acceptance scenario → failing automated test observed → minimal production code → passing targeted and module suites → refactor → full suite.

## Observability and security baseline

- Correlation ID from HTTP/job through logs and integration events.
- Structured logs with personal information masked.
- OpenTelemetry traces for HTTP, jobs, database and external adapters.
- Metrics for latency, error rate, outbox age, queue age, retries, dead letters and SSE connections.
- Readiness checks for PostgreSQL, Redis and required adapters; liveness remains process-local.
- Global rate limits plus stricter login limits; fail-closed decisions documented.
- Explicit CORS allowlist when credentials are enabled.
- Encrypted credentials with key identifiers and rotation strategy.
- Timeouts, bounded retries and circuit policy for every remote adapter.
- Sandboxed linter execution with CPU, memory and wall-clock limits.

## Strangler topology

Run NestJS and Adonis behind capability routing. Start with shadow reads, then one write owner per migrated capability. Emit temporary synchronization events only when necessary. Each module has cutover and rollback gates; retirement removes legacy code and compatibility infrastructure promptly.
