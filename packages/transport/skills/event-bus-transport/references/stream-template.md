# Byte stream integration template

Use this worksheet for stdin/stdout, pipes or other byte streams. Inspect the
producer and consumer first. Capture two adjacent messages as bytes, including
their delimiters or headers. Keep diagnostic output on a separate channel.

## Fill in the project decisions

| Decision | Record before coding |
| --- | --- |
| Direction | Which readable and writable belong to this peer? Who owns shutdown? |
| Framing | What marks a complete record? For length prefixes, specify width, byte order and whether the header counts. |
| Encoding | Which charset or binary format does the peer use? What represents an absent payload? |
| Bounds | Set maximum record bytes and pending bytes. Decide whether malformed input can be resynchronized. |
| Flow control | Which write or drain signal indicates capacity? Can reads be paused? |
| End of input | What happens to a partial record, queued writes and the other half of the connection? |

For example, if the existing protocol is newline-delimited JSON, the chunks
`{"id":"a"` and `}\n{"id":"b"}\n` yield two records. With length-prefixed
input the same newlines may be ordinary payload bytes. Follow the peer's framing.

## Sketch the boundary

Use this shape to identify the project-specific parser and writer. Adapt it
to the existing stream library. All names except the imported types are local.

```ts
import type { EventMessage, TransportEndpoint } from "@codemonument/event-bus-transport";

interface RecordParser {
  push(chunk: Uint8Array): Iterable<unknown>;
  finish(): Iterable<unknown>;
}
interface StreamPolicy {
  newParser(): RecordParser;
  frame(message: EventMessage): Uint8Array;
  writeAndDrain(bytes: Uint8Array, lifetime: AbortSignal): Promise<void>;
}
type BindStream = (policy: StreamPolicy, lifetime: AbortSignal) => TransportEndpoint;
```

- **Read** through one parser per connection. Bound lengths before allocation,
  retain incomplete records and handle split multibyte characters. Forward
  each complete envelope once per active listener. Let the codec validate it.
  Share the parser across subscribers so they cannot steal bytes from each other.
- **Write** one framed record per send. Resolve after the chosen write or drain
  condition. Reject on error, close or cancellation. A finite transport queue
  limits jobs, so enforce byte limits separately.
- **Finish** by flushing the parser once at EOF. Report truncation or framing
  errors through `options.onError`. If boundaries are lost, end the session.
  Remove listeners and release owned locks on teardown. Leave borrowed streams open.

Run [the endpoint contract](custom-endpoints.md) on an isolated pair. Split a
fixture at each byte boundary, join several frames, truncate the last record,
exceed the size limit and abort during a blocked write. Check that the same
valid input always produces the same event sequence.
