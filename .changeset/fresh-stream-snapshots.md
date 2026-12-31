---
"@codemonument/event-bus-core": patch
---

Keep the newest buffered snapshots with `drop-oldest` when readers change during a pending read, including readers created with `new ReadableStreamDefaultReader(stream)`.
