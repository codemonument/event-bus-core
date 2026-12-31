---
"@codemonument/event-bus-core": patch
---

Keep the newest buffered snapshots with `drop-oldest` when `stream.getReader()` acquires a new lock after the previous reader released its lock with a pending read.
