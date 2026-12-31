# @codemonument/event-bus-rxjs

Install alongside `@codemonument/event-bus-core` 3.x and RxJS 7.8.1 or later in 7.x.

## Install

TypeScript consumers need TypeScript 5.4 or newer for the built-in `NoInfer` type.

```sh
npm install @codemonument/event-bus-core@^3 @codemonument/event-bus-rxjs@^3 rxjs@^7.8.1
# or
bun add @codemonument/event-bus-core@^3 @codemonument/event-bus-rxjs@^3 rxjs@^7.8.1
# or
deno add jsr:@codemonument/event-bus-core@^3 jsr:@codemonument/event-bus-rxjs@^3 npm:rxjs@^7.8.1
```

## Usage

```ts
import { BusEvent, createChannel, EventBus } from "@codemonument/event-bus-core";
import { toObservable, withRxJS } from "@codemonument/event-bus-rxjs";
import { map, take } from "rxjs";

class Message extends BusEvent<string> {}
const bus = new EventBus<Message>();
const streams = withRxJS(bus);
streams.on$(Message).pipe(map(text => text.length), take(1)).subscribe(console.log);
bus.emit(new Message("hello"));

const levels = createChannel<number>();
const subscription = toObservable(levels).subscribe(console.log);
levels.emit(42);
subscription.unsubscribe();
```

`withRxJS(bus)` creates a read-only view. Emit on the original bus.
Use `on$(Type)` for typed payloads or `eventStreamAsObservable()` for whole events.
Each RxJS subscription attaches one listener. Completing a pipeline or unsubscribing
removes it. The native bus keeps its FIFO order for nested emissions.

`EventBusRxJS.subscribe(listener, { signal })` accepts an optional AbortSignal and
returns a cleanup function. An already aborted signal skips registration. For
RxJS Observables such as `on$(Type)`, use the usual RxJS subscription cleanup.

## Migrating from 1.x

To preserve immediate nested emissions and RxJS error reporting, import
`EventBusRxJS` from this package and keep importing `BusEvent` from Core.
For joint cleanup, collect observable subscriptions with RxJS `Subscription.add()`. Existing `on$()`, `emit()`, `eventStream$`,
`eventStreamAsObservable()` and `eventStreamAsAsyncIterable()` calls still work.

## Agent Skill

The npm package includes [event-bus-rxjs](skills/event-bus-rxjs/SKILL.md).
From a project with this package installed, use [TanStack Intent](https://tanstack.com/intent/latest/docs/overview)
to find and load the guidance for your installed version.

```sh
npx @tanstack/intent@0.5.7 list
npx @tanstack/intent@0.5.7 load @codemonument/event-bus-rxjs#event-bus-rxjs
```
