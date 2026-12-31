---
"@codemonument/event-bus-core": patch
"@codemonument/event-bus-rxjs": major
"@codemonument/event-bus-transport": major
---

Align all three packages at 3.0.0. Both adapters require Core 3. Apps on Core 2 should keep the 1.0.0 adapters until they upgrade.

Isolate asynchronous errors in reporting callbacks and release unused results on cancellation.
Transport now provides explicit disposal and creates manual subscriptions lazily.
