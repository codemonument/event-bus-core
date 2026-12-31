---
"@codemonument/event-bus-core": minor
"@codemonument/event-bus-rxjs": patch
---

Add `handleTyped` and `handleTypedOnce` for exact-class handlers and `emitSettled` to collect
their typed results with cancellation and optional global error reporting.
Both emission methods invoke handlers. Existing `on`, `once`, `subscribe` and
RxJS observers stay outside the result array. Synchronous dispatch now reports
returned promise rejections through the listener error handler.
