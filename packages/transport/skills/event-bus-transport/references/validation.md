# Validate at the boundary

Pick one of `schema`, a synchronous `validate` type guard, or `payload: false`.
Schema output must fit the constructor payload. Treat raw input as unknown.
Keep refinements free of side effects. Some schema vendors probe synchronous
validation before starting asynchronous work. Return validation issues for bad data.

```ts
import { defineEvent } from "@codemonument/event-bus-core";
import { createEventCodec } from "@codemonument/event-bus-transport";
import { z } from "zod";

class Updated extends defineEvent("updated.v1")<Date> {
  constructor(date: Date, readonly source: string) { super(date); }
}
const codec = createEventCodec([{
  event: Updated,
  schema: z.iso.datetime().transform(text => new Date(text)),
  serialize: date => date.toISOString(),
  create: date => new Updated(date, "remote"),
}]);
const wire = JSON.stringify(codec.encode(new Updated(new Date(), "local")));
const event = await codec.decodeAsync(JSON.parse(wire));
if (!(event.payload instanceof Date)) throw new Error("Missing Date");
```

Use a fresh instance of the exact registered class in `create`. Classes without
a static ID need an explicit `id`. A subclass inherits its parent's ID. Register
it with a distinct wire ID to send both. Local instance IDs remain unchanged.
Registering the same class twice fails even with different wire IDs.

Structured clone can carry Dates, Maps and BigInts. JSON stringifies Dates,
loses Map entries and undefined object fields, and rejects BigInts. Test the actual
channel. Use a tagged payload for optional values that must survive JSON.
Payloadless events require the payload key to be absent.

## Handle expected failures inline

```ts
import { defineEvent } from "@codemonument/event-bus-core";
import { createEventCodec, TransportError, type Result } from "@codemonument/event-bus-transport";

class Saved extends defineEvent("saved")<string> {}
const codec = createEventCodec([
  { event: Saved, validate: (v): v is string => typeof v === "string" },
]);
const encoded = codec.tryEncode(new Saved("42"));
if (!encoded.ok) throw encoded.error;
const decoded: Result<Saved, TransportError> = await codec.tryDecodeAsync(encoded.value);
if (!decoded.ok) throw decoded.error;
if (decoded.value.payload !== "42") throw new Error("Unexpected payload");

const invalid = codec.tryDecode({ id: "saved", payload: 42 });
if (invalid.ok || !(invalid.error instanceof TransportError) || invalid.error.code !== "INVALID_PAYLOAD") {
  throw new Error("Expected a typed payload error");
}
```
