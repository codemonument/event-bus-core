---
"@codemonument/event-bus-core": minor
"@codemonument/event-bus-rxjs": patch
---

Add typed `EventBus.emitSettled()` with cancellation and optional global error
reporting. Synchronous dispatch now reports returned promise rejections through
the listener error handler. RxJS observers stay outside the result array.
