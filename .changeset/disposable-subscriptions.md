---
"@codemonument/event-bus-core": major
"@codemonument/event-bus-transport": patch
---

Core registrations return callable `Subscription` handles that support `using`
and `DisposableStack.use`. Calling the handle directly still works. Custom
`Channel` and `ReadonlyEventBus` implementations must return disposable handles.
Plain `Subscribable` sources can keep returning `Unsubscribe` functions.
The transport guide shows how to combine these handles with disconnect callbacks.
