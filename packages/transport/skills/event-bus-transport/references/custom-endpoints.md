# Implement an endpoint

Map the channel's write and read lifecycle to TransportEndpoint. Accept unknown
input, verify peer identity and report framing errors via onError. Keep protocol
validation and event construction in the codec.

```ts
import type { TransportEndpoint } from "@codemonument/event-bus-transport";
import { checkEndpointContract } from "@codemonument/event-bus-transport/testing";

export function jsonPort(port: MessagePort): TransportEndpoint {
  return {
    send(message) { port.postMessage(JSON.stringify(message)); },
    subscribe(listener, { signal, onError } = {}) {
      const read = ({ data }: MessageEvent<unknown>) => {
        if (typeof data !== "string") return onError?.(new TypeError("Expected text"));
        let value: unknown;
        try { value = JSON.parse(data); }
        catch (error) { onError?.(error); return; }
        listener(value);
      };
      port.addEventListener("message", read, { signal });
      port.start();
      return () => port.removeEventListener("message", read);
    },
  };
}
const {port1, port2} = new MessageChannel();
try { await checkEndpointContract(jsonPort(port1), jsonPort(port2)); }
finally { port1.close(); port2.close(); }
```

The check sends three probes in each direction and checks order, shape, unsubscribe
and abort. Run on an isolated pair. Add channel-specific malformed frame, failure,
timeout and cleanup tests. Reject a failed send or throw synchronously.

For protocol decisions and channel-specific checks, use the [WebSocket template](websocket-template.md)
or the [byte stream template](stream-template.md).
For transferable buffers pass an explicit transfer list to postMessage. Copy
buffers first if another listener or queued link needs the original after dispatch.
