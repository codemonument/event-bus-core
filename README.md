# Event Bus Core

Core 3 provides typed events, channels, async iterators and Web Streams without runtime dependencies.
TypeScript consumers need TypeScript 5.4 or newer for the built-in `NoInfer` type.
The [1.x guide](docs/v1.md) covers the original RxJS API.

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

class Connected extends BusEvent<string, "connected"> {}
const bus = new EventBus<Connected>();
const off = bus.on(Connected, name => console.log(name));
bus.emit(new Connected("Ada"));
off();
```

- [Migration from 2.x and 1.x](docs/migration.md) covers native, mixed and compatibility consumers.
- [Core API and examples](packages/core/README.md) cover EventBus, Channel, async iteration and Web Streams.
- [Benchmarks](benchmarks/README.md) compare native dispatch with the 1.3.1 baseline.
- [RxJS adapter](packages/rxjs/README.md) provides observable views and the 1.x compatibility class.
- [Transport](packages/transport/README.md) validates and forwards events between workers, tabs and Node processes.

For callback consumers, replace `new EventBusRxJS()` with `new EventBus()`,
`bus.on$(Type).subscribe(fn)` with `bus.on(Type, fn)`, and `sub.unsubscribe()` with
`off()`. Nested emissions now run in FIFO order. Use `toAsyncIterable(bus)` for a full event stream.

## Why use Event Bus Core?

Define events in the modules that own them. Import the same class at the producer
and the listener. Editors can auto-import it, jump to its definition, find direct
references and rename it across modules. A class gives maintainers and coding agents
one place to look for the payload contract and its documentation. Independent
classes with the same name stay separate at runtime.

- **One value type** — use `createChannel<T>()` for store notifications or progress updates.
- **Known domain events** — use `new EventBus<Created | Deleted>()` to constrain producers and listeners. Give each class a distinct brand for type checking.
- **Open plugin host** — create `new EventBus()` once in the host. Plugins can introduce events without editing a central registry. Share the bus instance and the event constructors between participants.
- **Multiple consumers** — nested emits wait for the current synchronous dispatch to finish. A throwing listener is reported and the others keep running. Use async iteration, Web Streams or the optional RxJS adapter when consumers need different ways to read the same source.

### Where it fits

Use Core for live, in-process notifications within one JavaScript runtime.
For workers, tabs, sockets or separate processes, use a transport with stable
message IDs and validated payloads. Reconstruct local events at the boundary.
Structured cloning loses the prototype, duplicate module copies can have distinct
constructors, and minification can change `event.type`. For durable delivery,
retries or replay, use a queue or event log. Use `handleTyped` or `handleTypedOnce` to provide results for an exact event class and
`emitSettled` to collect them. Synchronous dispatch does not await listener promises.

See the [design decisions and roadmap](docs/product.md) for the reasoning behind these choices.

## Agent Skills

The npm packages include separate consumer skills for [Core](packages/core/skills/event-bus-core/SKILL.md), [RxJS](packages/rxjs/skills/event-bus-rxjs/SKILL.md) and [Transport](packages/transport/skills/event-bus-transport/SKILL.md). Run these commands in a
consumer project for the packages you have installed.

```sh
npx @tanstack/intent@0.5.7 list
npx @tanstack/intent@0.5.7 load @codemonument/event-bus-core#event-bus-core
npx @tanstack/intent@0.5.7 load @codemonument/event-bus-rxjs#event-bus-rxjs
npx @tanstack/intent@0.5.7 load @codemonument/event-bus-transport#event-bus-transport
```

## Development

Use Bun and Node.js 24. After `bun install --frozen-lockfile`, run the same checks as CI.

- `bun run check` runs `vp check` for formatting, type-aware linting and TypeScript contracts, including the negative cases in `tests/contracts.types.ts`.
- `bun run test` runs the runtime tests with Vitest.
- `bun run test:transport` exercises [live worker and IPC examples](packages/transport/examples), including a Chromium Service Worker restart. Install the browser once with `bunx playwright install --only-shell chromium`.
- `bun run test:playground` runs the Node snapshot example and the Bun RxJS example against local builds.
- `bun run check:package` builds and packs all three npm packages, compiles consumer fixtures with `tsc` against the packed declarations, checks the core in isolation, then runs the RxJS consumer with Node and Bun and the transport consumer with Node. This requires Bash, npm and tar.
  It also installs the three tarballs with strict peers in ignored directories under `playground/.release/`, runs `npm ls` and exercises consumers with RxJS 7.8.1 and 7.8.2. The 7.8.1 case also checks the declarations with TypeScript 5.4.2.
  The same check runs `intent list --json` and `intent load` in the temporary consumer
  populated from the npm tarballs. It verifies the loaded files and package versions,
  then compiles each TypeScript example as a separate strict NodeNext module against
  the packed declarations. This also covers TypeScript 7, whose compiler API the
  pinned Intent validator cannot use.

Use `bun run start` for the example and `bun run build` for the ESM build and declarations.

Run `bun run test:bundle` to verify that importing individual core exports excludes RxJS and Transport from a browser bundle and that the codec excludes the connection queues.

## Contributing changes

For a user-facing change, run `bun run changeset`, select the affected package,
and choose patch for fixes, minor for compatible features, or major for breaking
changes. Describe the impact and any migration steps. Commit the generated
`.changeset/*.md` file with your change. Documentation and tooling changes
that need no release can skip this step.

## Releases

Configure npm Trusted Publishing for each package with the repository
`codemonument/event-bus-core` and workflow `publish.yml`. Verify the JSR scope
and repository link before publishing a new package.

1. Review `bun run changeset:status` on a clean main branch.
2. Run `bun run changeset:version`. Review the changelogs, npm versions,
   JSR manifests, peer ranges and automatically synchronized skill metadata
   (`metadata.library_version`). Review the guidance against any changed APIs.
3. Run the CI checks above. In each changed package directory run
   `npm pack --dry-run` and `bunx jsr publish --dry-run`. Commit the release files.
4. Push a bare version tag for Core (e.g. `3.0.0`). After its publish workflow
   succeeds, verify Core is available on both registries. Then push a tag for each changed adapter (e.g. `rxjs-3.0.0` or `transport-3.0.0`).
   Each tag publishes only the selected package to JSR and npm.

Changesets links the packages so those released together share a version.
The adapters skip 2.x to align with Core 3. Unchanged packages can stay at their
previous version. Verify every adapter peer range before tagging.

### Retry a partial release

Rerun the failed Publish workflow on the original tag and commit. The workflow
checks the full JSR file list and SHA-256 checksums (including expanded imports)
and npm tarball integrity before skipping an existing version. A missing version
is published. If JSR succeeded and npm failed, this retries npm alone.
On a mismatch or registry error, stop and investigate the tag, build tools,
registry metadata and JSR import expansion. Never move a tag or overwrite a
published version. For changed contents prepare a new version and tag.
Verify both registries before releasing dependent packages.
