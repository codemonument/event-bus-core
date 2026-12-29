# Event Bus Core

This branch develops the dependency-free 2.0 API. The published 1.x API is
documented in [the RxJS guide](docs/v1.md).

- [Core API and examples](packages/core/README.md) cover EventBus, Channel, async iteration and Web Streams.
- [Benchmarks](benchmarks/README.md) compare native dispatch with the 1.3.1 baseline.
- The RxJS workspace is private during migration. Keep existing RxJS consumers on 1.x until the adapter is released.

For callback consumers, replace `new EventBusRxJS()` with `new EventBus()`,
`bus.on$(Type).subscribe(fn)` with `bus.on(Type, fn)`, and `sub.unsubscribe()` with
`off()`. Nested emissions now run in FIFO order. Use `toAsyncIterable(bus)` for a full event stream.

## Development

Use Bun and Node.js 24. After `bun install --frozen-lockfile`, run the same checks as CI.

- `bun run check` checks formatting, lint and TypeScript contracts, including the negative cases in `tests/contracts.types.ts`.
- `bun run test` runs the runtime tests with Vitest.
- `bun run check:package` builds and packs the npm package, then compiles and runs a temporary Node.js consumer against the archive. This requires Bash, npm and tar.

Use `bun run start` for the example and `bun run build` for the ESM build and declarations.

Run `bun run test:bundle` to verify that importing individual core exports excludes RxJS from a browser bundle.

## Contributing changes

For a user-facing change, run `bun run changeset`, select the affected package,
and choose patch for fixes, minor for compatible features, or major for breaking
changes. Describe the impact and any migration steps. Commit the generated
`.changeset/*.md` file with your change. Documentation and tooling changes
that need no release can skip this step.

## Releases

Keep npm Trusted Publishing configured for `publish.yml` in
`codemonument/event-bus-core` and the repository linked on JSR.

1. On a clean checkout of `main`, run `bun run changeset:status` to review pending bumps.
2. Run `bun run changeset:version` to consume the changesets, update
   `packages/core/package.json` and `CHANGELOG.md`, and sync `jsr.json`. Review the diff.
3. Run the four CI checks above, then from `packages/core` run `npm pack --dry-run` and
   `bunx jsr publish --dry-run`. Commit the release files and changeset deletions.
4. Push the release commit and its matching version tag without a leading `v`.
   The tag workflow verifies both manifests, then publishes TypeScript sources
   to JSR and the compiled package to npm. Do not run `changeset publish`.
