# Diagnose delivery

Inspect `result.error.code` when a codec result has `ok: false`.
For throwing methods catch TransportError and inspect its code. Use onError for link
processing failures. Record eventId and issue paths when present. Avoid logging
raw payloads and causes that may contain sensitive data.

| Code | Outcome and action |
| --- | --- |
| INVALID_REGISTRATION | Setup failed. Check ID, unique class and exactly one validation mode. |
| DUPLICATE_EVENT_ID | Setup failed. Give inherited classes separate wire IDs. |
| INVALID_MESSAGE | Dropped. Parse JSON first and supply an object with its own string ID. |
| UNKNOWN_EVENT_ID | Dropped. Compare peer versions and the receive allowlist. |
| INVALID_PAYLOAD | Dropped before construction. Check issues, transforms and key presence. |
| UNREGISTERED_EVENT | Explicit encode failed. Import the registered constructor. Automatic forwarding skips unregistered classes. |
| SERIALIZATION_FAILED | Encode failed. Test serialize against real payloads. |
| CONSTRUCTION_FAILED | Check the factory arguments and returned prototype. |
| ASYNC_VALIDATION_REQUIRED | Use decodeAsync for asynchronous schemas. |
| SEND_FAILED | Inspect cause for clone, serialization or channel errors. Reconnect before retry. |
| RECEIVE_FAILED | Check framing, messageerror and channel state. |
| QUEUE_OVERFLOW | Newest job rejected. Slow the producer, bound operation time or increase capacity after measuring memory. |

If delivery stops, check abort state, channel ownership and unresolved sends or
validators. Verify the sender's exact constructor and the receiver's local import.
Check Core onListenerError if dispatch succeeded. For echoes inspect duplicate links
and cycles before adding [routing metadata](protocol-evolution.md).
