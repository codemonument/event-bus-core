import { withRxJS, toObservable } from "../packages/rxjs/mod.ts";
import { EventBusRxJS } from "../packages/rxjs/mod.ts";
// Checked by vp check. Invalid calls must never run under Vitest.
import type { Observable } from "rxjs";
import { expectTypeOf } from "vite-plus/test";
import {
  BusEvent,
  defineEvent,
  EventBus,
  EventBusGroup,
  type EventualPayload,
  type NewableBusEvent,
  type payloadOf,
} from "../packages/core/mod.ts";
import { type DemoPayload, EventWithPayload, PlainEvent } from "./_testdata/events.mock.ts";

expectTypeOf<EventualPayload<void>>().toEqualTypeOf<void>();
expectTypeOf<EventualPayload<DemoPayload>>().toEqualTypeOf<DemoPayload>();
expectTypeOf<payloadOf<PlainEvent>>().toEqualTypeOf<void>();
expectTypeOf<payloadOf<EventWithPayload>>().toEqualTypeOf<DemoPayload>();
expectTypeOf(PlainEvent).toExtend<NewableBusEvent<PlainEvent>>();
expectTypeOf(EventWithPayload).toExtend<NewableBusEvent<EventWithPayload>>();

const plain = new PlainEvent();
const named = new EventWithPayload({ name: "Bob" });
expectTypeOf(plain.type).toEqualTypeOf<string>();
expectTypeOf(plain.payload).toEqualTypeOf<void>();
expectTypeOf(named.payload).toEqualTypeOf<DemoPayload>();
new PlainEvent(undefined);
// @ts-expect-error A void event cannot carry an object.
new PlainEvent({ name: "Bob" });
// @ts-expect-error The payload is required.
new EventWithPayload();
// @ts-expect-error Explicit undefined cannot stand in for a payload.
new EventWithPayload(undefined);
// @ts-expect-error The name must be a string.
new EventWithPayload({ name: 42 });
// @ts-expect-error Event types are read-only.
plain.type = "renamed";
// @ts-expect-error The payload reference is read-only.
named.payload = { name: "Alice" };

const bus = new EventBusRxJS();
expectTypeOf(bus.eventStreamAsObservable()).toEqualTypeOf<Observable<BusEvent<unknown>>>();
expectTypeOf(bus.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();
expectTypeOf(bus.on$(EventWithPayload)).toEqualTypeOf<Observable<DemoPayload>>();
// @ts-expect-error Listeners require an event constructor.
bus.on$(plain);

const group = new EventBusGroup(bus);
group.on(PlainEvent, (payload) => {
  expectTypeOf(payload).toEqualTypeOf<void>();
});
group.on(EventWithPayload, (payload) => {
  expectTypeOf(payload).toEqualTypeOf<DemoPayload>();
});
// @ts-expect-error The callback must accept the event's payload.
group.on(EventWithPayload, (payload: string) => payload.toUpperCase());

type Allowed = PlainEvent | EventWithPayload;
const union = new EventBusRxJS<Allowed>();
expectTypeOf(union.eventStreamAsObservable()).toEqualTypeOf<Observable<Allowed>>();
expectTypeOf(union.eventStream$).toEqualTypeOf<Observable<Allowed>>();
expectTypeOf(union.eventStreamAsAsyncIterable()).toEqualTypeOf<AsyncIterable<Allowed>>();
expectTypeOf(union.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();
expectTypeOf(union.on$(EventWithPayload)).toEqualTypeOf<Observable<DemoPayload>>();
union.emit(plain);
union.emit(named);

class StringEvent extends BusEvent<string> {}
// @ts-expect-error Neither member of the union carries a string.
union.on$(StringEvent);
// @ts-expect-error Only events in the union may be emitted.
union.emit(new StringEvent("hello"));

// Unbranded events with the same shape are structurally compatible.
class OtherPlainEvent extends BusEvent<void> {}
const restricted = new EventBusRxJS<PlainEvent>();
expectTypeOf(restricted.eventStreamAsObservable()).toEqualTypeOf<Observable<PlainEvent>>();
restricted.on$(OtherPlainEvent);
restricted.emit(new OtherPlainEvent());
// @ts-expect-error The bus only accepts payload-less events.
restricted.on$(EventWithPayload);
// @ts-expect-error The bus only accepts payload-less events.
restricted.emit(named);

class Started extends BusEvent<void, "started"> {}
class Stopped extends BusEvent<void, "stopped"> {}
const branded = new EventBusRxJS<Started>();
branded.on$(Started);
branded.emit(new Started());
// @ts-expect-error The payload is compatible but the brand differs.
branded.on$(Stopped);
// @ts-expect-error The payload is compatible but the brand differs.
branded.emit(new Stopped());

const native = new EventBus<Allowed>();
native.subscribe((event) => expectTypeOf(event).toEqualTypeOf<Allowed>());
native.on(EventWithPayload, (payload) => expectTypeOf(payload).toEqualTypeOf<DemoPayload>());
native.once(PlainEvent, (payload) => expectTypeOf(payload).toEqualTypeOf<void>());
// @ts-expect-error Listeners only accept allowed event classes.
native.on(StringEvent, () => {});
// @ts-expect-error Callback payloads must match the selected class.
native.once(EventWithPayload, (text: string) => text.toUpperCase());
// @ts-expect-error Unrelated events cannot be emitted.
native.emit(new StringEvent("hello"));
const nativeBranded = new EventBus<Started>();
// @ts-expect-error The brand is required even for one-shot listeners.
nativeBranded.once(Stopped, () => {});

const adapted = withRxJS(native);
expectTypeOf(adapted.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();
expectTypeOf(adapted.on$(EventWithPayload)).toEqualTypeOf<Observable<DemoPayload>>();
expectTypeOf(adapted.eventStreamAsObservable()).toEqualTypeOf<Observable<Allowed>>();
expectTypeOf(toObservable(native)).toEqualTypeOf<Observable<Allowed>>();
// @ts-expect-error The adapter must preserve the bus's allowed event classes.
adapted.on$(StringEvent);
// @ts-expect-error Equal payloads do not override the brand.
withRxJS(nativeBranded).on$(Stopped);

nativeBranded.on(Started, (payload) => expectTypeOf(payload).toEqualTypeOf<void>());
nativeBranded.emit(new Started());
// @ts-expect-error Identical payloads cannot bypass the allowed event brand.
nativeBranded.emit(new Stopped());
// @ts-expect-error Regular listeners must respect the same restriction as once.
nativeBranded.on(Stopped, () => {});

const pluginHost = new EventBus();
pluginHost.emit(new Started());
pluginHost.emit(new Stopped());
pluginHost.on(EventWithPayload, (payload) => expectTypeOf(payload).toEqualTypeOf<DemoPayload>());
// @ts-expect-error An open host still checks each listener against its event payload.
pluginHost.on(EventWithPayload, (payload: number) => payload.toFixed());

class DraftSaved extends defineEvent("draft.saved")<string> {}
class DraftDeleted extends defineEvent("draft.deleted")<string> {}
class DraftClosed extends defineEvent("draft.closed") {}
const drafts = new EventBus<DraftSaved | DraftClosed>();
expectTypeOf(DraftSaved.id).toEqualTypeOf<"draft.saved">();
expectTypeOf(new DraftSaved("42").id).toEqualTypeOf<"draft.saved">();
expectTypeOf<payloadOf<DraftSaved>>().toEqualTypeOf<string>();
drafts.subscribe((event) => {
  if (event.id === "draft.saved") expectTypeOf(event.payload).toEqualTypeOf<string>();
  else expectTypeOf(event.payload).toEqualTypeOf<void>();
});
drafts.emit(new DraftClosed());
new EventBus().on(DraftSaved, (value) => expectTypeOf(value).toEqualTypeOf<string>());
expectTypeOf(withRxJS(drafts).on$(DraftSaved)).toEqualTypeOf<Observable<string>>();
// @ts-expect-error A different ID excludes this event despite the matching payload.
drafts.emit(new DraftDeleted("42"));
// @ts-expect-error Only constructors from the union are allowed.
drafts.on(DraftDeleted, () => {});
// @ts-expect-error A payload is required.
new DraftSaved();
// @ts-expect-error Payload-less events cannot carry strings.
new DraftClosed("42");
// @ts-expect-error A widened string loses the discriminant.
defineEvent("draft" as string);

const adaptive = new EventBus<EventWithPayload>({ routing: "adaptive" });
adaptive.on(EventWithPayload, (payload) => {
  expectTypeOf(payload).toEqualTypeOf<DemoPayload>();
});
// @ts-expect-error Routing does not widen the allowed events.
adaptive.emit(plain);
// @ts-expect-error Unknown routing modes are rejected.
new EventBus({ routing: "indexed" });
