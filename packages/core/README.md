# @codemonument/event-bus-core

Typed synchronous events for Node.js, Bun, Deno and browsers. The core has no runtime dependencies.

## Install

```sh
npm install @codemonument/event-bus-core@^2
# or
bun add @codemonument/event-bus-core@^2
# or
deno add jsr:@codemonument/event-bus-core@^2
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
cleanup function. Use `new EventBusGroup(bus)` to manage multiple callbacks with
`group.on(...)` and `group.unsubscribeAll()`.

### Stable event types

Keep the prototype chain of an emitted event unchanged until delivery finishes,
including while the event is queued. While a subscription is active, do not
replace or redefine the event class’s `Symbol.hasInstance` or change its
prototype to redirect matches. These mutations are unsupported and can cause
missed deliveries. Normal subclassing is supported.

## Cancelling subscriptions

Pass `{ signal }` as the last argument to `channel.subscribe`, `bus.subscribe`,
`bus.on`, `bus.once` or `group.on` to stop registrations together.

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
safe after abort. Cleanup detaches the abort handler, and `once` does so before
calling the listener. Groups still use `unsubscribeAll()` for joint cleanup.

Existing one-argument `Subscribable<T>` sources remain compatible. They may ignore
options, so groups and stream adapters handle cancellation themselves.

## Dispatch

Listeners run in registration order. A nested `emit` queues the event and returns.
The outermost call drains the queue synchronously, so all listeners see events in
the same order. New listeners join on the next event. Removing a listener before
its turn skips it. There is no replay. Avoid cycles that continuously emit new events.

Synchronous listener exceptions go to `onListenerError(error, event)` in the
constructor options, or to `console.error` by default. Remaining listeners still run.
Handle rejected promises in the listener itself.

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
