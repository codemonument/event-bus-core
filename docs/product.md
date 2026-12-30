# Event Bus Core product decisions

## Supported use cases and guarantees

- **Live, in-process delivery.** A producer and its consumers share JavaScript objects and constructors. This makes local store notifications, domain events and plugin communication straightforward. Serialization, validation, durable queues and cross-process delivery belong at the application boundary.
- **Small API and installation.** Keep Core free of runtime dependencies. Export native features from one discoverable entry point. Test tree shaking in a consumer bundle. Keep RxJS and its operators in the separate adapter so only observable consumers install RxJS.
- **One source contract.** Use Channel for one value type, EventBus for class-based routing and Subscribable for adapters. Async iterators and Web Streams belong in Core. Give slow readers bounded buffering, explicit overflow behavior and cancellation. Avoid silent loss by default.
- **Searchable references.** Allow each module to own its event classes. Developers and agents can follow imports from definition to emitters and direct listeners, and refactor them with editor tools. Prefer explicit registrations of a shared handler. Subscribe to a base class deliberately when future subclasses should also match.
- **Open and closed buses.** A platform cannot enumerate future plugin events. Preserve the open default and infer each callback payload from its constructor. For a known domain, constrain the bus with a union. Test positive inference and invalid calls with Vitest expectTypeOf and TypeScript @ts-expect-error in tests/contracts.types.ts.
- **Predictable delivery.** Preserve global registration order within a bus, including full-event subscribers, inherited matches and once. Nested emissions run FIFO after current synchronous listeners. Skip removed registrations, defer new ones to the next event and remove once registrations before invocation. This lets independently authored consumers compose safely.
- **Failure and lifetime.** Isolate synchronous listener failures and expose onListenerError for reporting and test assertions. Synchronous emit does not await promises. Keep independent idempotent cleanup functions and support group cleanup and AbortSignal so callers can bind subscriptions to a lifetime.
- **Compatibility.** Keep runtime matching based on constructor identity. Document that TypeScript is structural, brands help only when distinct, and constructor names can change during bundling. Any stricter identity rule needs a migration plan.

## Open work and decision gates

1. Measure routing with both dense and sparse matches. Require compatibility tests for the guarantees above and compare small-bus overhead and bundle size before adopting an index.
2. Compare required brands with an additive class factory. Both allow reused IDs. Separate a stable diagnostic ID from a wire protocol. Keep existing classes working until a breaking change is explicitly approved.
3. Review asynchronous result collection separately. Decide ordering, nested emission, cancellation and rejection semantics before adding an API. Keep synchronous emit unchanged.
4. For consumer guidance, evaluate shipping versioned [Agent Skills](https://agentskills.io/specification) with each npm package via [TanStack Intent](https://tanstack.com/intent/latest). Include the skills in package files and test discovery from packed artifacts before advertising support. Keep contributor instructions separate.
5. **After the planned fixes**, design and run a coding-agent comparison with Rettime. Pin versions and models, use fresh workspaces and identical briefs, repeat each task and run hidden acceptance tests. Cover adding and renaming events, changing a payload, lifecycle cleanup, nested events, slow readers and listener failures. Score first-pass correctness, remaining bugs, time, tool calls and tokens. Separate equivalent tasks from library-specific guarantees. Treat discoverability benefits as hypotheses until measured.
