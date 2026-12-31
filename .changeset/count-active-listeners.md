---
"@codemonument/event-bus-core": major
---

Add `listenerCount()` to EventBus and Channel to count active registrations.
Custom implementations of `Channel<T>` must implement `listenerCount(): number`.
Sources that only implement `Subscribable<T>` need no changes.
