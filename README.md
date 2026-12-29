# Event Bus Core

Core 2 provides typed events, channels, async iterators and Web Streams without runtime dependencies.
The [1.x guide](docs/v1.md) covers the original RxJS API.

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

class Connected extends BusEvent<string> {}
const bus = new EventBus<Connected>();
const off = bus.on(Connected, name => console.log(name));
bus.emit(new Connected("Ada"));
off();
```

- [Migration from 1.x](docs/migration.md) covers native, mixed and compatibility consumers.
- [Core API and examples](packages/core/README.md) cover EventBus, Channel, async iteration and Web Streams.
- [Benchmarks](benchmarks/README.md) compare native dispatch with the 1.3.1 baseline.
- [RxJS adapter](packages/rxjs/README.md) provides observable views and the 1.x compatibility class.

For callback consumers, replace `new EventBusRxJS()` with `new EventBus()`,
`bus.on$(Type).subscribe(fn)` with `bus.on(Type, fn)`, and `sub.unsubscribe()` with
`off()`. Nested emissions now run in FIFO order. Use `toAsyncIterable(bus)` for a full event stream.

## Development

Use Bun and Node.js 24. After `bun install --frozen-lockfile`, run the same checks as CI.

- `bun run check` checks formatting, lint and TypeScript contracts, including the negative cases in `tests/contracts.types.ts`.
- `bun run test` runs the runtime tests with Vitest.
- `bun run test:playground` runs the Node snapshot example and the Bun RxJS example against local builds.
- `bun run check:package` builds and packs both npm packages, checks the core in isolation, then runs the adapter consumer with Node and Bun. This requires Bash, npm and tar.

Use `bun run start` for the example and `bun run build` for the ESM build and declarations.

Run `bun run test:bundle` to verify that importing individual core exports excludes RxJS from a browser bundle.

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
   JSR manifests and peer ranges.
3. Run the CI checks above. In each changed package directory run
   `npm pack --dry-run` and `bunx jsr publish --dry-run`. Commit the release files.
4. Push a bare version tag for Core (e.g. `2.0.0`). After its publish workflow
   succeeds, push the adapter tag (e.g. `rxjs-1.0.0`) if it changed.
   Each tag publishes only the selected package to JSR and npm.
