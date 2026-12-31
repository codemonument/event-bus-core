# Migrating to Core 3

## From Core 2.x

TypeScript consumers need TypeScript 5.4 or newer for the built-in `NoInfer` type. Upgrade the compiler before installing Core 3. Older compilers with `skipLibCheck` can silently infer listener payloads as `any`.

Upgrade Core and the adapters you use together. RxJS and Transport skip 2.x.
Use `@codemonument/event-bus-core@^3`, `@codemonument/event-bus-rxjs@^3`
with `rxjs@^7.8.1`, and `@codemonument/event-bus-transport@^3` as needed.
Applications staying on Core 2 should keep their compatible 1.x adapters.

- Replace `EventBusGroup` and `unsubscribeAll()` with a shared AbortController.
  Create a fresh controller for each lifetime. Bind methods explicitly in place
  of `callbackContext`. Replace `EventGroupCallback`, `EventGroupErrorCallback`
  and `defaultErrorCallback` with ordinary callbacks, local error handling or
  `onListenerError`. For scoped cleanup use `using` or `DisposableStack`.
- Existing cleanup calls still work. Custom channels must implement
  `listenerCount(): number` and return callable `Subscription` handles with
  `[Symbol.dispose]`. Plain `Subscribable` sources may return ordinary functions.
- Use `ReadonlyEventBus<E>` for subscribers, `EventClass<E>` for routing and
  `NewableBusEvent<E>` for construction. Replace `new C<P>(payload)` with
  `new C(payload)`. Supply a Transport factory for additional required arguments.
- `emit` still drains synchronously. Returned promise rejections now reach
  `onListenerError`. Use `emitSettled` for ordered results from matching
  `handleTyped` and `handleTypedOnce` registrations. Keep `on`, `once` and `subscribe` for
  observation. Handlers match only the exact class. Both emission methods invoke
  them, including one-shot handlers.

```ts
import { EventBus, defineEvent } from "@codemonument/event-bus-core";

class Saved extends defineEvent("saved")<string> {}
const bus = new EventBus<Saved>();
const lifetime = new AbortController();
const model = { last: "", update(id: string) { this.last = id; } };
bus.on(Saved, model.update.bind(model), { signal: lifetime.signal });
bus.once(Saved, id => console.log(id), { signal: lifetime.signal });
bus.emit(new Saved("42"));
lifetime.abort();
```

## Migrating from 1.x to Core 3

For the native API, install `@codemonument/event-bus-core@^3`. In this repository, run
`bun install --frozen-lockfile` and `bun run test:playground` to exercise local builds.

## Choose a migration path

| Existing use | Core 3 equivalent |
| --- | --- |
| `bus.emit(event)` | Unchanged |
| `bus.on$(Message).subscribe(fn)` | `bus.on(Message, fn)` |
| `bus.on$(Message).pipe(take(1)).subscribe(fn)` | `bus.once(Message, fn)` |
| `bus.eventStreamAsObservable().subscribe(fn)` | `bus.subscribe(fn)` |
| `subscription.unsubscribe()` | Call the function returned by the native registration |
| `bus.eventStreamAsAsyncIterable(options)` | `toAsyncIterable(bus, options)` |
| `bus.on$(Message).pipe(...)` | `withRxJS(bus).on$(Message).pipe(...)` |

For a callback-only app, import `EventBus` and your existing `BusEvent` base from
`@codemonument/event-bus-core`. Keep the class definitions, brands and allowed event union.
The native bus delivers nested emissions after the current event has reached its listeners.
Synchronous callback errors go to the configured `onListenerError` or to the console.

For mixed consumers, add `@codemonument/event-bus-rxjs` and RxJS ^7.8.1.
Use one native bus and create a read-only view with `withRxJS(bus)`.
Keep calling `.unsubscribe()` on actual RxJS subscriptions.
The [Bun example](../playground/bun/index.ts) combines a callback with an operator pipeline.

If code depends on immediate nested dispatch or RxJS error reporting, import
`EventBusRxJS` from the [adapter package](../packages/rxjs/README.md) instead.
Keep importing event classes from Core. Use RxJS `Subscription.add()` for grouped cleanup. This path preserves the 1.x
observable API while you migrate individual consumers.

## Initial state followed by updates

The [Node example](../playground/node/index.ts) covers a client that pauses after
receiving its initial state. Creating an iterable alone doesn't subscribe.
[Create the iterator](../playground/node/live.ts) **before** reading the snapshot.
Reuse it for subsequent reads and call its `return()` in a finally block.
Pass the connection's abort signal so disconnects also wake pending reads.

Use immutable snapshots for historical observations. The bus delivers references.
For incremental updates retain the default error policy and resynchronize from
a fresh snapshot on overflow. Only discard older values when each new value
contains the entire state needed by the reader.

For a service that only needs a change notification, use `const stop = bus.subscribe(onChange)`
and call `stop()` during teardown. This avoids an asynchronous queue and runs
the callback synchronously within dispatch.
