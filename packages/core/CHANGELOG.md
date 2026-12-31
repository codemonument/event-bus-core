# Changelog

## 3.0.1

### Patch Changes

- e4bd940: Keep the newest buffered snapshots with `drop-oldest` when readers change during a pending read, including readers created with `new ReadableStreamDefaultReader(stream)`.

## 3.0.0

### Major Changes

- 3bd9721: Add `listenerCount()` to EventBus and Channel to count active registrations.
  Custom implementations of `Channel<T>` must implement `listenerCount(): number`.
  Sources that only implement `Subscribable<T>` need no changes.
- f8b7d2f: Core registrations return callable `Subscription` handles that support `using`
  and `DisposableStack.use`. Calling the handle directly still works. Custom
  `Channel` and `ReadonlyEventBus` implementations must return disposable handles.
  Plain `Subscribable` sources can keep returning `Unsubscribe` functions.
  The transport guide shows how to combine these handles with disconnect callbacks.
- 1e3c61d: Use `ReadonlyEventBus` for subscription-only consumers, including `withRxJS`.

  Use `EventClass<E>` for routing and `NewableBusEvent<E>` for concrete constructors
  that accept the event payload alone. Remove explicit constructor type arguments
  from calls through `NewableBusEvent<E>`. The payload type now comes from `E`.
  Transport uses the same check to determine when a factory is required.
- 84aa683: Remove `EventBusGroup`, `EventGroupCallback`, `EventGroupErrorCallback` and
  `defaultErrorCallback`. Use a shared AbortSignal for joint cleanup or a
  DisposableStack for scoped subscriptions. Bind methods explicitly and handle
  errors in the listener or through the bus's `onListenerError` option.
- 240117c: TypeScript consumers need TypeScript 5.4 or newer. The public declarations use
  the built-in `NoInfer` type to infer payloads from the event class.

### Minor Changes

- 23deadd: Add opt-in adaptive routing with `new EventBus({ routing: "adaptive" })` for
  long-lived buses with many event classes. Linear routing remains the default.
- fd9b5db: Add `handleTyped` and `handleTypedOnce` for exact-class handlers and `emitSettled` to collect
  their typed results with cancellation and optional global error reporting.
  Both emission methods invoke handlers. Existing `on`, `once`, `subscribe` and
  RxJS observers stay outside the result array. Synchronous dispatch now reports
  returned promise rejections through the listener error handler.

### Patch Changes

- Isolate rejected promises from error reporters and release unused results
  when callers abort `emitSettled`.

## 2.1.0

### Minor Changes

- 9304aae: Support an optional AbortSignal on channel and event bus subscriptions, including
  EventBus.on, EventBus.once, EventBusGroup.on and EventBus.subscribe. Existing
  manual cleanup functions continue to work.
- edc6633: Add `defineEvent("draft.saved")` for class-based events with a stable string ID on
  the constructor and instances. The ID also serves as the TypeScript brand.
  Existing BusEvent classes and local dispatch continue to work unchanged.

### Patch Changes

- a8dee8d: Ship a versioned Agent Skill in the Core npm package so TanStack Intent can discover consumer guidance and TypeScript examples alongside the installed API.
- deba88c: Keep `BusEvent` brands in TypeScript without creating a `__brand` property on event instances.

## 2.0.0

### Major Changes

- fdafeac: Use EventBus with on(), once() and subscribe() for synchronous FIFO dispatch.
  The core no longer exports EventBusRxJS or depends on RxJS. Replace on$(Type).subscribe(fn)
  with on(Type, fn) and call the returned cleanup function. Use toAsyncIterable(bus)
  for async iteration. Add createChannel() and toReadableStream() for native push sources.

## 1.3.1 - 2026-12-29

- Clarify how class-based filtering and raw event streams work.
- Expand regression coverage for event delivery, subscription cleanup and type safety.
- Verify the packed npm module and its declarations in CI.

## 1.3.0 - 2026-12-29

- Replace async-iterator-from-rx to preserve bursts while async consumers are busy.
  Each iterator subscribes on creation and buffers 256 events by default. Overflow
  now ends the iterator with a RangeError unless a drop policy is selected.
- Add capacity, overflow and AbortSignal options to eventStreamAsAsyncIterable(),
  and export toAsyncIterable() for Subscribable sources.

## 1.2.1 - 2026-12-29

- Resume npm releases with ESM and TypeScript declarations alongside JSR.
- Migrate development and tests to Bun, Vite+ and Vitest.

## 1.2.0 - 2025-08-06

- re-release of 1.1.0, but with a fix for the type issues
- add branding support to BusEvent
- add explanations for the branding support in the readme

## 1.1.0 - 2025-08-06 - not published due to slow type issues

- add eventStreamAsAsyncIterable() to EventBusRxJS
- remove abandoned evt event emitter (never worked)
- add TAllowedEvents type parameter to EventBusRxJS, to restrict the events that
  can be emitted and received
- add tests for this new TAllowedEvents type parameter

## 1.0.5 - 2025-07-27

- avoid slow types

## 1.0.4 - 2025-07-27

- remove dnt build script
- migrate from ./deps to jsr imports

## 1.0.3 - 2025-07-27

- fix link to jsr in badge in readme
- update install instructions in readme
- rename Readme.md to README.md, so that JSR finds it

## 1.0.2 - 2025-07-27

- add jsr badge to readme
- dropping deno.land/x deployment

## 1.0.1 - 2025-07-27

- first release on jsr

## 1.0.0 - 2024-03-11

- Upgrade rxjs to 7.8.1 and added it to matchers in dnt-build to be able to have
  it as peer dependency in the resulting package.json
- Consider this the first stable version, I'm using the beta versions for a long
  time now!

## 1.0.0.beta.7 - 2024-02-15

- Upgrade dnt compiler to 0.40.0
- Upgrade zod to 3.22.4
- Upgrade npm:tsd for type testing to 0.30.4
- upgrade std lib to 0.215.0

## 1.0.0.beta.6 - 2022-11-16

- Add new class EventBusGroup. Allows the user to interact with the event bus in
  a callback-style way. Records all created subscriptions to the filtered rxjs
  event streams and is able to unregister them all at once.
- Add tests for EventBusRxJS and EventBusGroup
- **Breaking Change**: Rename EventBusRxJs to EventBusRxJS
- Export EventBusRxJS as "default" EventBus identifier

## 1.0.0-beta.5 - 2022-11-15

- Allow Event Classes extending BaseEvent<T> to not declare the `type` key. Will
  be set to this.constructor.name per default, which evaluates to the classname
  of the Event Class extending BaseEvent<T> automatically.
- Re-label possibility to override the `type` property of Event Classes as
  explicit definition of this type key.

## 1.0.0-beta.4 - 2022-11-14

- Adjusted readme to include usage instructions
- Update example in ./examples/main.ts

## 1.0.0-beta.3 - 2022-11-14

- compiled from deno at https://github.com/codemonument/event-bus-core
- should work with rxjs right now

## 1.0.0-beta.2

- on npm

## 1.0.0-beta.1

- on npm
