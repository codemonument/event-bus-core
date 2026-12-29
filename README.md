# Event Bus Core

Event Bus Core is a library for creating event buses in Node.js and Deno. Based
on RXJS, with nicely typed event classes.

## Installation

Install from [JSR](https://jsr.io/@codemonument/event-bus-core) for the current release.

```bash
deno add jsr:@codemonument/event-bus-core
# Node.js
npx jsr add @codemonument/event-bus-core
```

The [npm package](https://www.npmjs.com/package/@codemonument/event-bus-core)
ships ESM and TypeScript declarations starting with 1.2.1.

```bash
npm install @codemonument/event-bus-core
# or
bun add @codemonument/event-bus-core
```

## Development

Use Bun and Node.js 24. Run `bun install --frozen-lockfile`, then
`bun run check` for formatting, lint and type checks, `bun run test` for Vitest,
`bun run start` for the example and `bun run build` for the ESM build and declarations.

Run `bun run test:bundle` to verify that importing only the async adapter excludes RxJS from a browser bundle.

## Releases

Configure npm Trusted Publishing for the GitHub Actions workflow `publish.yml`
in `codemonument/event-bus-core` and keep the repository linked on JSR.
Update the version in both `package.json` and `jsr.json`. Check the package
contents with `npm pack --dry-run` and `bunx jsr publish --dry-run`.
Push the matching version tag without a leading `v` to publish TypeScript
sources to JSR and the compiled package to npm.

## How to Import (in Deno, Node and Bun)

```ts
import { EventBusRxJS as EventBus } from "@codemonument/event-bus-core";
```

## Usage

```ts
import { EventBusRxJS as EventBus } from "@codemonument/event-bus-core";

// Create new EventBus instance
const bus = new EventBus();

// Create an empty bus event
export class PlainEvent extends BusEvent<void> {}

// Create a bus event with payload
export interface DemoPayload {
  value: number;
}
export class EventWithPayload extends BusEvent<DemoPayload> {}

// Subscribe to events
const sub1 = bus.on$(PlainEvent).subscribe(() => {
  console.log(`Received PlainEvent!`);
});

const sub2 = bus.on$(EventWithPayload).subscribe((payload: DemoPayload) => {
  console.log(`Received EventWithPayload!`, payload);
});

// Emit events
bus.emit(new PlainEvent());
bus.emit(new EventWithPayload({ value: 10 }));

// Clean up your rxjs subscriptions!
sub1.unsubscribe();
sub2.unsubscribe();
```

## Reading events asynchronously

```ts
import { BusEvent, EventBusRxJS } from "@codemonument/event-bus-core";

class Update extends BusEvent<number> {}
const bus = new EventBusRxJS<Update>();
const updates = bus.eventStreamAsAsyncIterable({ capacity: 64 });

async function readOne() {
  for await (const event of updates) {
    console.log(event.payload);
    break;
  }
}

const reading = readOne();
bus.emit(new Update(1));
await reading;
```

Each loop subscribes when it creates its iterator. There is no replay of earlier events.
Every iterator buffers up to 256 unread events by default and delivers them in order.
Choose a positive safe integer for `capacity`. The `overflow` option controls a full buffer.

- `"error"` (default) unsubscribes, clears the queue and rejects the next read with a `RangeError`.
- `"drop-oldest"` makes room for the incoming event by discarding the oldest buffered event.
- `"drop-newest"` ignores the incoming event.

Pass an `AbortSignal` as `signal` to cancel. Pending reads (or the next read when idle)
reject with the abort reason. Later reads return `done: true`. Leaving a loop with
`break` releases its subscription. For manual iteration, call `return()` when done.

For other push sources, import `toAsyncIterable(source, options)` from the same package.
The source must implement `Subscribable<T>`, where `subscribe(listener)` returns a cleanup function.

## CAUTION: Use Branding for BusEvents with same payload type!

NOTE: If you have two or more events with the same payload type, YOU SHOULD
BRAND THEM! This avoids incomplete IDE type checks and runtime errors due to the
type system not being able to warn you in all cases!

If you want to distinguish between two events with the same payload type, you
can use a brand. This is important for IDE Autocompletion, but (technically)
does not affect the runtime behavior (as long as you don't make errors due to
unbranded events). For example, if you have two event classes with a different
name but the same payload type, you can create the following situation:

```ts
class MyEvent extends BusEvent<void> {}
class MyOtherEvent extends BusEvent<void> {}

// This should restrict the EventBus to only be able to emit or listen to "MyEvent" instances
const ebus = new EventBus<MyEvent>();

ebus.on$(MyOtherEvent).subscribe(() => {
  // This will not be called, since MyOtherEvent is not emitted on the bus,
  // but TS allows you to pass it to on$, since MyEvent and MyOtherEvent both extend BusEvent<void>
});

ebus.emit(new MyEvent());
```

This does not happen when using branded events:

```ts
class MyEvent extends BusEvent<void, "MyEvent"> {}
class MyOtherEvent extends BusEvent<void, "MyOtherEvent"> {}

// This should restrict the EventBus to only be able to emit or listen to "MyEvent" instances
const ebus = new EventBus<MyEvent>();

// ! => this will now throw a type error, since MyOtherEvent is not in the allowed events
// and MyEvent and MyOtherEvent are different types due to the branding
ebus.on$(MyOtherEvent).subscribe(() => {});
```

## Note: You don't need branding if all your events have different payload types!

## Advanced Usages

You can subscribe to the underlying RxJS Observable of this event bus, called
bus.eventStream$.
This exposes the raw events to you.
Normally you don't need this and it's better to use the bus.on$ method which
filters to a specific event.

```ts
bus.eventStream$.subscribe((event: unknown) => {
  console.log(`Received Event: `, event);
});
```

Normally, the `type` key of the BusEvent base-class is auto generated as
`this.constructor.name`, which will contain the name of the class extending the
BusEvent base-class. This `type` key is used to match the event listeners with
the events on the bus. However, if you have two classes called the same name,
this will collide. To avoid this, you can override the `type` key in your event
class with a custom string like this:

```ts
export class ExplicitTypeEvent extends BusEvent<void> {
  override type = "my-explicit-event-type";
}
```

## Todos in this Repo

1. Switch from the class-based approach to a StandardSchema (aka zod, valibot,
   arktype, etc.) approach => better for serialization

2. Idea: Add an adapter for websocketApi to my event bus

```ts
// Example websocket integration in solidstart via vinxie
websocket: {
        async open(peer) {},
        async message(peer, msg) {},
        async close(peer, details) {},
        async error(peer, error) {},
    },
// Example websocket integration in bun
Bun.serve({
  fetch(req, server) {}, // upgrade logic
  websocket: {
    message(ws, message) {}, // a message is received
    open(ws) {}, // a socket is opened
    close(ws, code, message) {}, // a socket is closed
    drain(ws) {}, // the socket is ready to receive more data
  },
});
```

## Considerations

## Adding a Response mechanism to the event bus?

- or maybe on top of the event bus?

=> this would make my event bus a kind of websocket protocol

## Consideration: Adding `seroval` package for serialization, like solidStart does

## Switchting to standard Webstreams?

- pro: standardised spec
- contra: more difficult to have one stream be sent to mutliple listeners and
  correctly closing all of them

## Switchting to standard browser observable api?

- not enough support right now, current implemntation runs in all browsers and
  on all server platforms

---

# Repo Log

## 2025-07-27

- add deployment to jsr.io and optimize readme, examples, tests and playgrounds

## 2022-11-14

- Compilation for npm works now with dnt! https://github.com/denoland/dnt
- Setup deployment to deno.land/x & npmjs.org

## 2022-09-05

- Templated from
  https://github.com/codemonument/deno-module-template/commit/beb8dab612b9c71a7772064353fcd5e2ca9ecd85
