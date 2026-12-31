---
name: event-bus-rxjs
description: Use when adapting Event Bus Core channels or buses to RxJS, cleaning up observable pipelines, or migrating a legacy EventBusRxJS consumer to @codemonument/event-bus-rxjs.
metadata:
  type: core
  library: "@codemonument/event-bus-rxjs"
  library_version: "1.0.0"
---

# Event Bus RxJS

Use the adapter with peers `@codemonument/event-bus-core@^2.0.0` and
`rxjs@^7.8.1`. Keep the original bus as the producer. Call `withRxJS(bus)`
once to expose a read-only view to observable consumers.

## Select payloads or whole events

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";
import { withRxJS } from "@codemonument/event-bus-rxjs";
import { map, take } from "rxjs";

class Saved extends BusEvent<string, "draft.saved"> {}
const bus = new EventBus<Saved>();
const view = withRxJS(bus);
const audit = view.eventStreamAsObservable().subscribe(event => console.log(event.payload));
const first = view.on$(Saved).pipe(map(id => id.length), take(1)).subscribe(console.log);
try {
  bus.emit(new Saved("42"));
} finally {
  first.unsubscribe();
  audit.unsubscribe();
}
```

Import the producer's constructor for `on$`. It matches subclasses and delivers
the payload. Use `eventStreamAsObservable()` when downstream code needs the
event instance. Nested emissions retain Core's FIFO order.

## Adapt a channel or custom source

```ts
import { createChannel } from "@codemonument/event-bus-core";
import { toObservable } from "@codemonument/event-bus-rxjs";

const levels = createChannel<number>();
const subscription = toObservable(levels).subscribe(console.log);
try {
  levels.emit(42);
} finally {
  subscription.unsubscribe();
}
```

`toObservable(source)` forwards the values of any Core `Subscribable<T>`.
Passing a bus gives whole events. Each subscription attaches a listener.
Subscribe before emitting because Core has no replay. Completion detaches
the listener. Tie unsubscribe to teardown even with `take(1)` if the event
might never arrive.

## Preserve legacy behavior

When migrating Core 1.x code that relies on immediate nested dispatch or RxJS
error reporting, import `EventBusRxJS` from the adapter and `BusEvent` and
`EventBusGroup` from Core. Keep the compatibility bus's `emit` and `on$` calls.
Its direct `subscribe(listener)` returns a cleanup function. Observable
subscriptions return an RxJS Subscription. Before switching to a wrapped
native bus, test the order of two listeners where the first emits another
event, and verify how the application reports failures.
