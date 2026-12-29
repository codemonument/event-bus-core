---
"@codemonument/event-bus-core": major
---

Use EventBus with on(), once() and subscribe() for synchronous FIFO dispatch.
The core no longer exports EventBusRxJS or depends on RxJS. Replace on$(Type).subscribe(fn)
with on(Type, fn) and call the returned cleanup function. Use toAsyncIterable(bus)
for async iteration. Add createChannel() and toReadableStream() for native push sources.
