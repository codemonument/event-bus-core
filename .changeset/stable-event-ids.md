---
"@codemonument/event-bus-core": minor
---

Add `defineEvent("draft.saved")` for class-based events with a stable string ID on
the constructor and instances. The ID also serves as the TypeScript brand.
Existing BusEvent classes and local dispatch continue to work unchanged.
