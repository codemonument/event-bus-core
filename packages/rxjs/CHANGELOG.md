# @codemonument/event-bus-rxjs

## 3.0.0

- Use Core 3 and TypeScript 5.4 or newer. This adapter skips 2.x to align with Core.
  Keep the 1.0.0 adapter if your application still uses Core 2.
- `withRxJS` accepts a `ReadonlyEventBus`. Its `on$()` subscriptions now use native
  routing, including adaptive routing. Observers stay outside `emitSettled` results.
- Pass an optional AbortSignal to `EventBusRxJS.subscribe` for lifecycle cleanup.
- The npm package includes a versioned Agent Skill for TanStack Intent.

## 1.0.0

### Major Changes

- ef5512c: Add withRxJS and toObservable for native sources. Import EventBusRxJS from
  @codemonument/event-bus-rxjs to retain the 1.x dispatch model.

### Patch Changes

- Updated dependencies [fdafeac]
  - @codemonument/event-bus-core@2.0.0
