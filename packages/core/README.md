# @codemonument/event-bus-core

Typed synchronous events for Node.js, Bun, Deno and browsers. The core has no runtime dependencies.

## When to use Core

Use a channel for a single stream of live values, a typed bus for related domain
events, or an open bus for plugins that introduce their own events. Define each
event alongside its producer and import the same class in consumers. Its references
are searchable and distinct classes can share a name without colliding at runtime.

Keep dispatch in one JavaScript runtime. Workers, tabs and network peers need a
transport and an explicit message format. Structured cloning loses class identity.
Recreate events with local constructors after validating incoming data. Treat
`event.type` as a diagnostic name because minifiers can change it. Use a durable
queue or log when consumers need retries or replay.

## Install

TypeScript consumers need TypeScript 5.4 or newer for the built-in `NoInfer` type.

```sh
npm install @codemonument/event-bus-core@^3
# or
bun add @codemonument/event-bus-core@^3
# or
deno add jsr:@codemonument/event-bus-core@^3
```

## Usage

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

class Message extends BusEvent<string, "message"> {}
class Closed extends BusEvent<void, "closed"> {}

const bus = new EventBus<Message | Closed>();
const off = bus.on(Message, text => console.log(text));
bus.once(Closed, () => console.log("Closed"));
bus.emit(new Message("Hello"));
off();
bus.emit(new Closed());
```

Use a unique second type argument (brand) to distinguish classes with identical payloads
at compile time. At runtime, `on` and `once` use `instanceof` and include subclasses.
`subscribe` receives every complete event. Each registration returns its own idempotent
cleanup function.

`bus.listenerCount()` and `channel.listenerCount()` return the total number of active
registrations. Each registration counts separately, even for the same callback.
The bus counts `on`, `once`, `subscribe`, `handleTyped` and `handleTypedOnce` across all event
classes. Both one-shot registrations leave the count before invocation.

## Subscription-only consumers

Use `ReadonlyEventBus` for consumers that need `on`, `once` and `subscribe`.
This TypeScript interface hides `emit`, `emitSettled`, `handleTyped` and `handleTypedOnce` at compile time. The runtime object stays the same.

```ts
import type { ReadonlyEventBus } from "@codemonument/event-bus-core";

function logMessages(events: ReadonlyEventBus<Message | Closed>) {
  return events.on(Message, text => console.log(text));
}

const stopLogging = logMessages(bus);
```

Use `EventClass<E>` for routing with `instanceof`. Abstract bases and classes with
extra constructor arguments work here. Use `NewableBusEvent<E>` when calling
`new Constructor(payload)`. A void payload may be omitted. Events that require
additional arguments need a factory for construction.

## Adaptive routing

The default `routing: "linear"` checks every subscription. For a long-lived bus
with many distinct event classes and few matches per emit, opt in when creating it.

```ts
const updates = new EventBus({ routing: "adaptive" });
updates.on(Message, text => console.log(text));
updates.emit(new Message("Hello"));
```

Adaptive routing maintains an index as listeners register and unsubscribe.
It currently uses that index for delivery at 16 or more distinct indexable
prototypes and returns to a full scan below that threshold. Raw subscriptions
and custom `Symbol.hasInstance` checks still run in registration order.
Registration takes more time and memory, so prefer the default for small buses
or frequent subscription changes.

### Stable event types

Keep the prototype chain of an emitted event unchanged until delivery finishes,
including while the event is queued. While a subscription is active, do not
replace or redefine the event class’s `Symbol.hasInstance` or change its
prototype to redirect matches. These mutations are unsupported and can cause
missed deliveries. Normal subclassing is supported.

## Automatic cleanup

Core returns a callable `Subscription` from `bus.on`, `bus.once`, `bus.handleTyped`,
`bus.handleTypedOnce`, `bus.subscribe`
and `channel.subscribe`. Call it to stop early or use `using` to stop
when the enclosing block exits, including on return or error.

```ts
async function logDuring(job: () => Promise<void>) {
  using messages = bus.on(Message, text => console.log(text));
  await job();
}
```

Await the work inside the scope so the listener stays active until it settles.
For a dynamic number of registrations, use `using stack = new DisposableStack()`
and `stack.use(bus.on(Message, handler))`. For a generic `Subscribable<T>` that
returns a plain cleanup function, use `stack.defer(source.subscribe(handler))`.

Automatic cleanup requires `Symbol.dispose` and native or transpiled `using`.
The stack examples also require `DisposableStack`. In older runtimes, install
the necessary polyfills before subscribing or call the cleanup function directly.

## Migrating from EventBusGroup

Core 3 removes `EventBusGroup`. Pass a shared signal to registrations and call
`controller.abort()` instead of `group.unsubscribeAll()`. Create a new controller
for each lifecycle. For block-scoped work, use `using` or `DisposableStack` as above.
Replace `callbackContext` with an arrow function or a bound method. Handle local
errors inside the callback or set `onListenerError` on the bus for shared handling.

## Cancelling subscriptions

Pass `{ signal }` as the last argument to `channel.subscribe`, `bus.subscribe`,
`bus.on`, `bus.once`, `bus.handleTyped` or `bus.handleTypedOnce` to stop registrations together.

```ts
const controller = new AbortController();
const { signal } = controller;
const stop = bus.on(Message, text => console.log(text), { signal });
bus.once(Closed, () => console.log("Closed"), { signal });
stop(); // Remove just the Message listener.
controller.abort(); // Cancel any remaining registrations using this signal.
```

An already aborted signal skips registration. Aborting silently skips listeners
still waiting for their turn, including on queued events. Manual cleanup remains
safe after abort. Cleanup detaches the abort handler, and both one-shot methods do so before
calling the listener.

Existing one-argument `Subscribable<T>` sources remain compatible. They may ignore
options, so stream adapters handle cancellation themselves.

## Stable event IDs

Use `defineEvent` when you need a readable ID that survives class renames and
minification. The same literal brands the event and discriminates unions.

```ts
import { defineEvent, EventBus } from "@codemonument/event-bus-core";

class Saved extends defineEvent("draft.saved")<string> {}
class Closed extends defineEvent("draft.closed") {}

const drafts = new EventBus<Saved | Closed>();
drafts.subscribe(event => {
  if (event.id === Saved.id) console.log(event.payload.toUpperCase());
});
drafts.emit(new Saved("abc"));
drafts.emit(new Closed());
```

The payload defaults to `void`. Subclasses inherit the ID. Choose distinct IDs
for unrelated events since TypeScript can accept matching IDs and payloads.
Listeners still match by `instanceof`, even when IDs coincide. The diagnostic
`event.type` remains the class name by default. An ID alone does not validate
incoming data or restore a cloned instance.
Use the optional `@codemonument/event-bus-transport` package for validated cross-runtime delivery.

## Sharing handlers and extending a host

Register the same function explicitly for each supported event. This keeps both
subscriptions visible in reference searches and lets you remove them independently.

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

type User = { id: string };
class Created extends BusEvent<User, "users.created"> {}
class Deleted extends BusEvent<User, "users.deleted"> {}

const users = new EventBus<Created | Deleted>();
const audit = (user: User) => console.log(user.id);
const stopCreated = users.on(Created, audit);
const stopDeleted = users.on(Deleted, audit);
users.emit(new Created({ id: "42" }));
stopCreated();
stopDeleted();
```

For a plugin platform, the host can expose `new EventBus()` without enumerating
every future event. Plugins still get typed payloads from `on(Created, audit)`.
Share the constructor from a common module. Loading a second copy can break matching.

Advanced use: use `on` with a base class when the observer should also receive **future**
subclasses. When tracing an event, check base-class listeners and `subscribe` too.

## Dispatch

Listeners run in registration order. A nested `emit` queues the event and returns.
The outermost call drains the queue synchronously, so all listeners see events in
the same order. New listeners join on the next event. Removing a listener before
its turn skips it. There is no replay. Avoid cycles that continuously emit new events.

With `emit`, thrown errors and rejected promises returned by listeners go to `onListenerError(error, event)` in the
constructor options, or to `console.error` by default. Remaining listeners still run.
Dispatch stays synchronous. Promise rejections are reported later.

## Awaiting handler results

Declare the result as the third argument of `BusEvent`, or use
`class Calculate extends defineEvent("calculate")<number, number> {}`.

```ts
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

class Calculate extends BusEvent<number, "calculate", number> {}
const bus = new EventBus<Calculate>();
bus.on(Calculate, n => console.log("Input", n));
bus.handleTyped(Calculate, n => n * 2);
bus.handleTypedOnce(Calculate, async n => n + 1);

const results = await bus.emitSettled(new Calculate(4));
for (const result of results) {
  if (result.status === "fulfilled") console.log(result.value); // 8, then 5
  else console.error(result.reason); // unknown
}
```

Both `emit` and `emitSettled` invoke observers and handlers in one synchronous
FIFO dispatch. Only `emitSettled` collects results.

| Registration | Match | Contributes a result |
| --- | --- | --- |
| `subscribe` | Every event | No |
| `on`, `once` | `instanceof`, including subclasses | No |
| `handleTyped`, `handleTypedOnce` | Exact event prototype | Yes |

For `class Special extends Calculate {}`, a `Special` reaches `on(Calculate, ...)`.
Register `handleTyped(Special, ...)` separately to return a result for it. A subclass
leaves `handleTypedOnce(Calculate, ...)` active. The first direct `Calculate` removes
that handler before invocation, even with plain `emit` or a throwing callback.

Use a concrete class with a fixed result type. For a generic base, declare
a separate subclass per result contract. Type arguments alone share the same
runtime prototype. The handler type rejects erased `any` and `unknown` results.
Return the declared result or a promise of it.

Matching `handleTyped` and `handleTypedOnce` callbacks start in registration order. Their promises
can overlap. The returned array preserves that order, with one entry per invoked
handler and `[]` for no matches. The result type defaults to `void`. Return any
asynchronous work you want the bus to await. A nested emission uses the same
synchronous FIFO queue. Its completion counts toward the parent only when a
parent handler awaits or returns it.

Thrown errors and rejected promises produce rejected entries. Pass
`{ reportErrorsGlobal: true }` to also send them to the bus error handler.
Await and inspect the results. A floating-promise lint rule can flag ignored
calls. Observers registered via `on`, `once` or `subscribe` (including stream adapters) run
without contributing results or delaying completion. Their errors always go
to the bus error handler.

Pass `{ signal }` to reject with `signal.reason` on abort. Aborting before the
event reaches the front of the queue skips delivery. Once delivery starts,
aborting stops the wait and leaves the handlers running. The collector releases
buffered results on abort. With `reportErrorsGlobal` enabled, a pending handler
can retain the event for late error reporting.

## Channels and streams

Use a channel for values that don't need class-based routing.

```ts
import { createChannel, toAsyncIterable, toReadableStream } from "@codemonument/event-bus-core";

const levels = createChannel<number>();
const reader = toReadableStream(levels, { capacity: 1, overflow: "drop-oldest" }).getReader();
levels.emit(42);
console.log((await reader.read()).value);
await reader.cancel();

const iterator = toAsyncIterable(levels)[Symbol.asyncIterator]();
levels.emit(43);
console.log((await iterator.next()).value);
await iterator.return?.();
```

Both adapters accept any `Subscribable<T>`, including an EventBus. Web Streams
subscribe on construction. Async iterables subscribe separately for each iterator.
Cancel the stream or break out of the loop to release the subscription.
Pass an AbortSignal as `signal` to stop with the abort reason.

Each reader buffers up to `capacity` unread values (default 256). On overflow,
`"error"` clears the buffer, unsubscribes and reports a RangeError.
`"drop-oldest"` retains the newest values and `"drop-newest"` ignores incoming
values until space is available. These policies cannot slow down the producer.

With Web Streams, `drop-oldest` buffers until the stream requests a chunk via
`pull()`. A synchronous burst can replace values before pending `read()` calls
reach that callback. Use this mode for replaceable snapshots. For a queue that
reserves values for every pending request, use `toAsyncIterable` and `next()`.


## Testing listener failures

A successful return from `emit` does not prove that every callback succeeded.
Collect synchronous errors and assert **after** dispatch. Throwing inside the error
handler is also isolated. Use `emitSettled` to test async handlers.

```ts
import { deepStrictEqual } from "node:assert";
import { BusEvent, EventBus } from "@codemonument/event-bus-core";

class Saved extends BusEvent<string, "saved"> {}
const errors: unknown[] = [];
const seen: string[] = [];
const bus = new EventBus<Saved>({ onListenerError: error => errors.push(error) });
bus.on(Saved, id => seen.push(id));
bus.emit(new Saved("42"));
deepStrictEqual(errors, []);
deepStrictEqual(seen, ["42"]);
```

## Agent Skill

The npm package includes [event-bus-core](skills/event-bus-core/SKILL.md).
From a project with this package installed, use [TanStack Intent](https://tanstack.com/intent/latest/docs/overview)
to find and load the guidance for your installed version.

```sh
npx @tanstack/intent@0.5.7 list
npx @tanstack/intent@0.5.7 load @codemonument/event-bus-core#event-bus-core
```
