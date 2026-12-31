# Event Bus Transport

TypeScript consumers need TypeScript 5.4 or newer for the built-in `NoInfer` type.

Exchange live events between JavaScript runtimes. Each side validates messages and
constructs its own class instances, preserving local `instanceof` and base listeners.

```sh
npm install @codemonument/event-bus-core@^3 @codemonument/event-bus-transport@^3
```

Use a Standard Schema V1 implementation you already have or pass a type guard.
The package uses `@standard-schema/spec` only for declarations.

```ts
import { defineEvent, EventBus } from "@codemonument/event-bus-core";
import { createEventCodec, withTransport, messagePortTransport } from "@codemonument/event-bus-transport";
import { z } from "zod";

class Saved extends defineEvent("draft.saved.v1")<string> {}
class Closed extends defineEvent("draft.closed.v1") {}
const codec = createEventCodec([
  { event: Saved, schema: z.string() },
  { event: Closed, payload: false },
]);

export function attach(port: MessagePort, signal: AbortSignal) {
  const bus = new EventBus<Saved | Closed>();
  const transport = withTransport(bus, codec);
  const disconnect = transport.connect(messagePortTransport(port), {
    signal, capacity: 256, direction: "both",
    onError: error => console.error(error.code, error.eventId, error.issues),
  });
  return { bus, disconnect };
}
```

Call `attach` at each end. Register `bus.on(Saved, callback)` on the receiver
before calling `bus.emit(new Saved("42"))` on the sender. Disconnect or abort,
then close the port you own. See the [complete two-bus example](skills/event-bus-transport/SKILL.md).

## Automatic cleanup during an async task

With the `attach` helper above, keep the connection and the listener alive
until the task settles. Both are released on return or error.

```ts
async function observeSaves(port: MessagePort, signal: AbortSignal, run: () => Promise<void>) {
  using connection = new DisposableStack();
  const { bus, disconnect } = attach(port, signal);
  connection.defer(disconnect);
  using saves = bus.on(Saved, id => console.log("Saved", id), { signal });
  await run();
}
```

The Core listener is disposed first. The stack then calls `disconnect()`.
Use `defer` for plain cleanup functions from `transport.connect` and
`transport.subscribe`. The caller still owns the port. Disconnecting cancels
pending jobs, so await any required acknowledgement inside `run`.

This example requires native or transpiled `using`, `Symbol.dispose` and
`DisposableStack`. Without them, call the listener cleanup and `disconnect()`
in a `finally` block.

## Runnable integrations

The [examples directory](examples/README.md) ships with the package. It includes
both ends of a MessageChannel, BroadcastChannel, dedicated worker, Service Worker,
Node worker thread and forked child process.

For application-specific protocols, use the [WebSocket template](skills/event-bus-transport/references/websocket-template.md)
or [byte stream template](skills/event-bus-transport/references/stream-template.md).
Each guide includes a decision table, local TypeScript types and test cases.
The application supplies the endpoint and selects the wire format.

## Handle codec results

Use `tryEncode`, `tryDecode` or `await tryDecodeAsync` to handle failures inline.
The exported `Result<T, E>` type narrows on `ok`. Success carries an EventMessage
for encoding or a local event for decoding. Failure carries a TransportError.

```ts
const result = await codec.tryDecodeAsync(raw);
if (result.ok) {
  bus.emit(result.value);
} else {
  console.error(result.error.code, result.error.issues);
}
```

Use the async variant for schemas that return promises. The synchronous variant
reports `ASYNC_VALIDATION_REQUIRED` for those schemas. The original methods
still throw or reject. Registration errors throw at setup and live connections
continue reporting failures through `onError`.

## Contracts

- `createEventCodec([...])` maps exact constructors to unique wire IDs. A registration
  uses `event.id` on the class or an explicit `id`. `codec.accepts(event)` checks the
  prototype. Encode returns `{ id, payload }` or `{ id }` for `payload: false`.
  It keeps payload references unless `serialize` copies them. Treat queued data as immutable.
- `codec.decode(raw)` validates synchronously. `await codec.decodeAsync(raw)` supports
  both forms. Extra envelope fields are ignored. Validation precedes construction.
  [Validation and conversion](skills/event-bus-transport/references/validation.md) covers
  schema output types, custom constructors and JSON.
- `withTransport(bus, codec, defaults?)` forwards only registered classes.
  `connect(endpoint, options?)` returns an idempotent disconnect function.
  Use `direction: "send"`, `"receive"` or `"both"` (default). Use separate codecs and
  one-way links for asymmetric permissions. Authenticate peers in the application.
- Call `transport.dispose()` to permanently disconnect all links, clear pending queues
  and stop manual I/O. Repeated disposal is safe. Later calls do nothing. Active
  sends may finish. Close the underlying ports or workers you own separately.
- For manual I/O, `transport.subscribe(send, options?)` returns unsubscribe.
  `await transport.receive(raw)` settles after dispatch, rejection reported through
  `onError`, or cancellation. Use codec methods directly for throwable errors.
  Manual subscribers share a single source. Each connected endpoint has its own source.
  An incoming instance skips its source during dispatch. Other links and newly created
  follow-up events still forward. Avoid cyclic routing without deduplication.
- Each direction processes jobs FIFO independently, including async validation and
  sends. Receiving is asynchronous even for sync guards. Local Core dispatch stays
  synchronous. Each queue holds up to `capacity` jobs including active work (default 256).
  Overflow rejects the newest job and reports `QUEUE_OVERFLOW`. Disconnect clears
  pending jobs and suppresses late dispatch. Already started sends and validators
  may finish. Set a deadline in your adapter for operations that can hang.
- Supply `signal`, `capacity` and `onError` on the transport or per link.
  Either signal ends the link. Codec and setup errors throw directly. Processing
  errors go to the callback or the console. Bus listener errors use Core's
  `onListenerError`. No replay, acknowledgments, persistence or automatic retries.

See the [endpoint guide](skills/event-bus-transport/references/choosing-an-adapter.md),
[extension contract](skills/event-bus-transport/references/custom-endpoints.md) and
[error reference](skills/event-bus-transport/references/troubleshooting.md).
