# Node peers

```ts
import { nodeIpcTransport, nodeWorkerTransport } from "@codemonument/event-bus-transport/node";
import type { Transport } from "@codemonument/event-bus-transport";
import { parentPort } from "node:worker_threads";

export function attachChild(transport: Transport) {
  const link = parentPort ? nodeWorkerTransport(parentPort) : nodeIpcTransport(process);
  const stop = transport.connect(link);
  process.once("disconnect", stop);
  return () => { process.off("disconnect", stop); stop(); };
}
```

On the parent pass a Worker to nodeWorkerTransport or a forked ChildProcess to
nodeIpcTransport. Install error, exit and disconnect handlers on the resource owner.
Stop the link before replacing a process. Use a dedicated IPC channel and agree
on JSON or advanced serialization at fork time. IPC send completion means the
channel accepted the write. Use an application acknowledgment for processing.

For other executables adapt the [byte stream template](stream-template.md) to the peer protocol.
