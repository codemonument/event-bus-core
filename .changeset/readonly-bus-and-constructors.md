---
"@codemonument/event-bus-core": major
"@codemonument/event-bus-rxjs": minor
"@codemonument/event-bus-transport": patch
---

Use `ReadonlyEventBus` for subscription-only consumers, including `withRxJS`.

Use `EventClass<E>` for routing and `NewableBusEvent<E>` for concrete constructors
that accept the event payload alone. Remove explicit constructor type arguments
from calls through `NewableBusEvent<E>`. The payload type now comes from `E`.
Transport uses the same check to determine when a factory is required.
