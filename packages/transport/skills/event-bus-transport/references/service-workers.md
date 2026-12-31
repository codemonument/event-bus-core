# Service Worker handshake

Use a same-origin page in a secure context. Register a module worker and await
`navigator.serviceWorker.ready`. Use the active worker even on first load before
the page has a controller. Create a fresh MessageChannel for each connection.

```ts
import { messagePortTransport, type Transport } from "@codemonument/event-bus-transport";

export async function connect(transport: Transport) {
  const registration = await navigator.serviceWorker.ready;
  const worker = registration.active;
  if (!worker) throw new Error("Worker stopped");
  const { port1, port2 } = new MessageChannel();
  const stop = transport.connect(messagePortTransport(port1));
  try {
    worker.postMessage("connect", [port2]);
  } catch (error) {
    stop();
    port1.close();
    port2.close();
    throw error;
  }
  return () => { stop(); port1.close(); };
}
```

In the worker's message handler check the origin, authorized client, handshake tag
and transferred port. Attach the worker's transport to `event.ports[0]` and emit a
registered ready event. Subscribe to ready on the page before connecting. Start
traffic only after ready. Tie worker cleanup to port closure or a session timeout.

On controllerchange, close the old session and repeat the handshake. A worker
can also stop without a controller change. Use a heartbeat or request deadline
to detect a stale port, then reconnect with bounded backoff. For work that must
survive suspension, send a direct worker message and use the extendable event's
waitUntil with the full application task. Port traffic alone gives no lifetime guarantee.
Test replacement separately from a cold start and an expired session.
