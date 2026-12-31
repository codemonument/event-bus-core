---
name: event-bus-core
description: Use when adding or refactoring typed events, managing listener lifetimes, debugging nested dispatch, choosing adapters for workers, IPC or RxJS, or buffering live values with @codemonument/event-bus-core.
metadata:
  type: core
  library: "@codemonument/event-bus-core"
  library_version: "3.0.0"
---

# Event Bus Core

Use Core 3 with 3.x adapters. Replace legacy `EventBusGroup` registrations
with a shared AbortSignal and bind methods explicitly.

Use `createChannel<T>()` for one value type. Use `new EventBus()` when plugins
can introduce new event classes. For a known domain, constrain the bus with a
union. Both deliver live values within one JavaScript runtime without replay.

Keep the default linear routing for small buses or frequent subscription
changes. For a long-lived bus with many classes and few matches per emit,
consider `new EventBus({ routing: "adaptive" })`. Keep event prototypes and
`Symbol.hasInstance` stable while subscriptions are active.

## Choose the integration

| Task | Entry point |
| --- | --- |
| Local events, async iteration or Web Streams | Stay in Core. Use the examples below. |
| RxJS observables or 1.x compatibility | Load `@codemonument/event-bus-rxjs#event-bus-rxjs`. |
| Validate external messages and restore local classes | Use `createEventCodec` from Transport. |
| Forward bus events to workers, tabs or Node IPC | Use `withTransport` and the matching endpoint. |
| Integrate another communication channel | Implement `TransportEndpoint` and run `checkEndpointContract`. |

For any transport task, load `@codemonument/event-bus-transport#event-bus-transport`
from the optional package. Its examples and error reference match the installed version.

## Add or change a domain event

Export the class from its owning module and import that same constructor in
producers and listeners. Use distinct literal brands for events with the same
payload shape. TypeScript is structural, so reused brands can still collide.
Runtime routing uses `instanceof` and includes subclasses. Use `BusEvent<P, Brand>`
for a type-only brand. When callers also need a stable runtime ID, use
`defineEvent` and keep the literal unchanged across class renames. Read it
from `Saved.id` or `event.id`.

```ts
import { defineEvent, EventBus } from "@codemonument/event-bus-core";

class Saved extends defineEvent("draft.saved")<string> {}
class Deleted extends defineEvent("draft.deleted")<string> {}

const errors: unknown[] = [];
const drafts = new EventBus<Saved | Deleted>({
  onListenerError: error => errors.push(error),
});
const audit = (id: string) => console.log(id);
const stopSaved = drafts.on(Saved, audit);
const stopDeleted = drafts.on(Deleted, audit);
try {
  drafts.emit(new Saved("42"));
  if (errors.length) throw new AggregateError(errors);
} finally {
  stopSaved();
  stopDeleted();
}
```

When changing a payload, follow class references to emitters and explicit
registrations. Also check base-class listeners and `bus.subscribe`, which
receives whole events. Use `on` or `once` for payloads. Register shared handlers
separately unless future subclasses should match too. For joint cleanup pass
`{ signal: controller.signal }` to each registration and call `controller.abort()`.
For block-scoped subscriptions use `using` when the runtime supports it.

If a listener never fires, check for duplicate constructor copies or cloned
objects. Validate external data and construct a local instance at the boundary.
Choose a stable wire identifier separately because minification can change `event.type`.

## Diagnose ordering and failures

Listeners run in registration order. A nested emit queues its event FIFO until
the current listeners finish. A removed registration is skipped, a new one
starts on the next event and both `once` and `handleTypedOnce` detach before invocation. Each direct
registration has independent, idempotent cleanup.

Collect synchronous failures via `onListenerError` and assert after the outer
emit returns. Throws in listeners and in the reporter are isolated. `emit`
reports returned promise rejections later. Both emission methods invoke
handlers and observers in registration order. Use `on`, `once` or `subscribe`
for observation. Their errors always go to the global reporter.

For results use `handleTyped` or `handleTypedOnce` with a concrete event class and a fixed
result type. They match only the exact prototype. Register subclasses separately.
A plain `emit` also consumes a matching `handleTypedOnce`. Await `emitSettled` and
inspect each entry. Use `reportErrorsGlobal: true` to report handler failures centrally.

```ts
import { defineEvent, EventBus } from "@codemonument/event-bus-core";

class Calculate extends defineEvent("calculate")<number, number> {}
const bus = new EventBus<Calculate>();
bus.on(Calculate, n => console.log("Input", n));
bus.handleTyped(Calculate, n => n * 2);
bus.handleTypedOnce(Calculate, async n => n + 1);
const results = await bus.emitSettled(new Calculate(4));
for (const result of results) {
  if (result.status === "fulfilled") console.log(result.value);
  else console.error(result.reason);
}
```

## Bound a slow reader

```ts
import { createChannel, toAsyncIterable } from "@codemonument/event-bus-core";

const levels = createChannel<number>();
const readings = toAsyncIterable(levels, { capacity: 1, overflow: "drop-oldest" });
const reader = readings[Symbol.asyncIterator]();
try {
  levels.emit(10);
  levels.emit(12);
  console.log((await reader.next()).value); // 12
} finally {
  await reader.return?.();
}
```

Each iterator subscribes on creation. Breaking a for-await loop cleans it up.
`toReadableStream(source, options)` subscribes immediately. Cancel the reader
when finished. Both accept a `Subscribable<T>` and support cancellation via
`options.signal`. The default buffer holds 256 unread values. Overflow clears
it, unsubscribes and raises RangeError. Choose `drop-oldest` for latest state
or `drop-newest` to preserve queued values only when loss is acceptable.
For concurrent pending reads use `toAsyncIterable` when each request must
reserve a value. A Web Stream with `drop-oldest` can replace chunks before
the first pull. Neither adapter slows the producer.
