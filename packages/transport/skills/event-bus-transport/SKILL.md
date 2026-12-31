---
name: event-bus-transport
description: Use when transferring Event Bus Core events between workers, tabs or processes, validating messages, adapting WebSockets or byte streams, adding custom endpoints, or debugging ordering, echoes and disconnects.
metadata:
  type: core
  library: "@codemonument/event-bus-transport"
  library_version: "3.0.0"
---

# Event Bus Transport

Use Transport 3 with `@codemonument/event-bus-core@^3`. Call `transport.dispose()`
to stop every link and manual subscription permanently. Disconnect individual links
when other links should remain active. Close owned resources separately.

Use Core alone for local events. At a runtime boundary, share stable IDs and import
the local event classes used by the receiving bus. Register only the classes the
peer may send or receive. Check the sender before handing data to the codec.

## Wire a connection

Choose an endpoint in [choosing-an-adapter](references/choosing-an-adapter.md).
For manual I/O use `codec.tryEncode(event)` and `await codec.tryDecodeAsync(raw)`.
Check `result.ok` before using `result.value`. On failure branch on `result.error.code`.
Use `tryDecode` only with synchronous schemas. For automatic forwarding, connect one
endpoint per peer. Install both sides before emitting.

```ts
import { EventBus, defineEvent } from "@codemonument/event-bus-core";
import { createEventCodec, messagePortTransport, withTransport } from "@codemonument/event-bus-transport";

class Saved extends defineEvent("draft.saved.v1")<string> {}
class Closed extends defineEvent("draft.closed.v1") {}
const codec = createEventCodec([
  { event: Saved, validate: (v): v is string => typeof v === "string" },
  { event: Closed, payload: false },
]);
const sender = new EventBus<Saved | Closed>();
const receiver = new EventBus<Saved | Closed>();
const { port1, port2 } = new MessageChannel();
const stop = withTransport(sender, codec).connect(messagePortTransport(port1));
const detach = withTransport(receiver, codec).connect(messagePortTransport(port2));
try {
  const next = new Promise<string>(resolve => receiver.once(Saved, resolve));
  sender.emit(new Saved("42"));
  if (await next !== "42") throw new Error("Missing draft");
} finally {
  stop();
  detach();
  port1.close();
  port2.close();
}
```

## Extend or diagnose

- For Standard Schema, transformed payloads, inheritance and factories, read [validation](references/validation.md).
- For port handshakes, controller changes and suspended workers, read [service-workers](references/service-workers.md).
- For Node worker threads and child IPC, read [node-processes](references/node-processes.md).
- For WebSocket protocols, use the [socket template](references/websocket-template.md).
- For stdin/stdout, pipes or framed byte streams, use the [stream template](references/stream-template.md).
- For a new channel, transfer lists or JSON framing, read [custom-endpoints](references/custom-endpoints.md).
- For migration, routing loops, retry and offline delivery, read [protocol-evolution](references/protocol-evolution.md).
- For error codes, queue pressure and missing events, read [troubleshooting](references/troubleshooting.md).

Verify each direction with a round trip, one malformed message and a send after
disconnect. Confirm exactly one local delivery, no construction for invalid input
and no delivery after disconnect. Keep retries and resource ownership in the application.
