# WebSocket integration template

Use this worksheet when the peer already speaks WebSocket. Find the peer's
protocol, authorization checks and a real request and reply fixture first.
Keep the endpoint in the application. The names below are local design prompts.

## Fill in the project decisions

| Decision | Record before coding |
| --- | --- |
| Owner | Who opens, authenticates, replaces and closes the socket? |
| Protocol | Which negotiated subprotocol, text or binary representation, and message limit does the peer expect? |
| Mapping | Which field identifies an event? Which frames are heartbeats, acknowledgments or unrelated traffic? |
| Permissions | Which event IDs may this peer send and receive after authentication? |
| Congestion | At what buffered byte count should a write wait or fail? What ends the wait? |
| Recovery | Which side detects a stale session? Which messages, if any, are safe to replay? |

For example, a peer might send a text message containing
`{"topic":"draft.saved","data":"42"}`. Map that to
`{ id: "draft.saved", payload: "42" }` before passing it to the listener.
Preserve the distinction between absent data and explicit null. Use the actual
peer's format when mapping the response.

## Sketch the boundary

Copy the shape into the application and fill in the protocol-specific operations.
The package exports only the shared endpoint and message types shown here.

```ts
import type { EventMessage, TransportEndpoint } from "@codemonument/event-bus-transport";

type Incoming =
  | { kind: "event"; envelope: unknown }
  | { kind: "control" }
  | { kind: "ignore" };

interface SocketPolicy<Frame> {
  encode(message: EventMessage): Frame;
  classify(frame: Frame): Incoming;
  waitForCapacity(bytes: number, lifetime: AbortSignal): Promise<void>;
}
type BindSocket<Frame> = (
  socket: WebSocket,
  policy: SocketPolicy<Frame>,
  lifetime: AbortSignal,
) => TransportEndpoint;
```

- **Send** after authentication and open. Encode once, enforce the byte limit,
  wait for capacity, then recheck the session and open state before sending.
  Reject a failed write. A queued write says nothing about peer processing.
- **Subscribe** to complete messages. Check size and classify before forwarding
  event envelopes as unknown. Report malformed frames through `options.onError`.
  Preserve order if converting binary data asynchronously. The codec validates
  the payload and constructs the local event.
- **Disconnect** by removing the handlers owned by the subscription on abort
  or unsubscribe. On close, cancel capacity waits and detach the old link.
  Bind a replacement only after its own handshake.

Run [the endpoint contract](custom-endpoints.md) on an isolated pair. Then
test a control frame between events, an unauthorized ID, a malformed frame,
a close during a blocked write and a late message from the old session.
