---
"@codemonument/event-bus-core": major
---

Remove `EventBusGroup`, `EventGroupCallback`, `EventGroupErrorCallback` and
`defaultErrorCallback`. Use a shared AbortSignal for joint cleanup or a
DisposableStack for scoped subscriptions. Bind methods explicitly and handle
errors in the listener or through the bus's `onListenerError` option.
