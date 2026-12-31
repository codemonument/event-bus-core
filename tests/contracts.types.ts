import { withRxJS, toObservable } from "../packages/rxjs/mod.ts";
import { EventBusRxJS } from "../packages/rxjs/mod.ts";
// Checked by vp check. Invalid calls must never run under Vitest.
import type { Observable } from "rxjs";
import { expectTypeOf } from "vite-plus/test";
import {
  BusEvent,
  defineEvent,
  EventBus,
  type EventClass,
  type AnyBusEvent,
  type SettledResult,
  type EventualPayload,
  type ReadonlyEventBus,
  type Subscription,
  type Subscribable,
  type Unsubscribe,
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
expectTypeOf(bus.eventStreamAsObservable()).toEqualTypeOf<Observable<AnyBusEvent>>();
expectTypeOf(bus.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();
expectTypeOf(bus.on$(EventWithPayload)).toEqualTypeOf<Observable<DemoPayload>>();
// @ts-expect-error Listeners require an event constructor.
bus.on$(plain);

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

const view: ReadonlyEventBus<DraftSaved | DraftClosed> = drafts;
const options = { signal: new AbortController().signal };
expectTypeOf(
  view.subscribe((event) => {
    expectTypeOf(event).toEqualTypeOf<DraftSaved | DraftClosed>();
  }, options),
).toEqualTypeOf<Subscription>();
expectTypeOf(
  view.on(
    DraftSaved,
    (value) => {
      expectTypeOf(value).toEqualTypeOf<string>();
    },
    options,
  ),
).toEqualTypeOf<Subscription>();
expectTypeOf(view.once(DraftClosed, () => {}, options)).toEqualTypeOf<Subscription>();
expectTypeOf(withRxJS(view).eventStreamAsObservable()).toEqualTypeOf<
  Observable<DraftSaved | DraftClosed>
>();
// @ts-expect-error The subscription-only view cannot emit.
view.emit(new DraftClosed());
// @ts-expect-error Read-only subscriptions preserve event brands.
view.on(DraftDeleted, () => {});
// @ts-expect-error once requires the selected payload type.
view.once(DraftSaved, (payload: number) => payload.toFixed());

abstract class TextBase extends BusEvent<string> {}
class Contextual extends TextBase {
  constructor(
    text: string,
    readonly context: number,
  ) {
    super(text);
  }
}
expectTypeOf(TextBase).toExtend<EventClass<TextBase>>();
expectTypeOf(Contextual).toExtend<EventClass<TextBase>>();
expectTypeOf(TextBase).not.toExtend<NewableBusEvent<TextBase>>();
expectTypeOf(Contextual).not.toExtend<NewableBusEvent<Contextual>>();
expectTypeOf(DraftDeleted).not.toExtend<NewableBusEvent<DraftSaved>>();
expectTypeOf(DraftDeleted).not.toExtend<EventClass<DraftSaved>>();
expectTypeOf(plain).not.toExtend<EventClass<PlainEvent>>();
const route: EventClass<TextBase> = Contextual;
pluginHost.on(route, (text) => expectTypeOf(text).toEqualTypeOf<string>());
// @ts-expect-error Routing does not guarantee a concrete constructor.
new route();

const SavedCtor: NewableBusEvent<DraftSaved> = DraftSaved;
const ClosedCtor: NewableBusEvent<DraftClosed> = DraftClosed;
expectTypeOf(new SavedCtor("42")).toEqualTypeOf<DraftSaved>();
expectTypeOf(new ClosedCtor()).toEqualTypeOf<DraftClosed>();
new ClosedCtor(undefined);
// @ts-expect-error A concrete constructor requires the non-void payload.
new SavedCtor();
// @ts-expect-error The payload must be a string.
new SavedCtor(42);
// @ts-expect-error A void event rejects payloads.
new ClosedCtor("42");
// @ts-expect-error Constructors must accept the full payload type.
const _narrow: NewableBusEvent<TextBase> = class extends TextBase {
  constructor(text: "only") {
    super(text);
  }
};

const adaptive = new EventBus<EventWithPayload>({ routing: "adaptive" });
adaptive.on(EventWithPayload, (payload) => {
  expectTypeOf(payload).toEqualTypeOf<DemoPayload>();
});
// @ts-expect-error Routing does not widen the allowed events.
adaptive.emit(plain);
// @ts-expect-error Unknown routing modes are rejected.
new EventBus({ routing: "indexed" });

const simpleSource: Subscribable<number> = { subscribe: () => () => {} };
expectTypeOf(simpleSource.subscribe(() => {})).toEqualTypeOf<Unsubscribe>();
expectTypeOf<Subscription>().toExtend<Unsubscribe>();
expectTypeOf<Unsubscribe>().not.toExtend<Subscription>();

class Calculate extends BusEvent<number, "calculate", number> {}
class Valid extends defineEvent("valid")<string, boolean> {}
const typed = new EventBus<Calculate | Valid>();
typed.handleTyped(Calculate, (n) => n * 2);
typed.handleTypedOnce(Valid, async (text) => text.length > 0);
expectTypeOf(typed.emitSettled(new Calculate(2))).toEqualTypeOf<Promise<SettledResult<number>[]>>();
expectTypeOf(new EventBus().emitSettled(new Valid("test"))).toEqualTypeOf<
  Promise<SettledResult<boolean>[]>
>();
expectTypeOf(typed.emitSettled(new Valid("test"), { reportErrorsGlobal: true })).toEqualTypeOf<
  Promise<SettledResult<boolean>[]>
>();
expectTypeOf<Extract<SettledResult<number>, { status: "rejected" }>["reason"]>().toBeUnknown();
expectTypeOf<payloadOf<Calculate>>().toEqualTypeOf<number>();
// @ts-expect-error Handlers must return the declared result.
typed.handleTyped(Calculate, () => {});
// @ts-expect-error Even an open bus checks the selected event's async result.
new EventBus().handleTypedOnce(Calculate, async () => "wrong");
// @ts-expect-error The result type is invariant.
const _narrowResult: BusEvent<number, "calculate", number> = new (class extends BusEvent<
  number,
  "calculate",
  42
> {})(1);
// @ts-expect-error The allowed event union also applies to emitSettled.
void typed.emitSettled(plain);
// @ts-expect-error Read-only views cannot dispatch.
void view.emitSettled(new DraftClosed());

typed.on(Calculate, (n) => n.toFixed());
typed.once(Valid, () => {});
expectTypeOf(typed.handleTyped(Calculate, (n) => n + 1, options)).toEqualTypeOf<Subscription>();
expectTypeOf(
  typed.handleTypedOnce(Valid, async (text) => !!text, options),
).toEqualTypeOf<Subscription>();
pluginHost.handleTyped(Contextual, (text) => {
  expectTypeOf(text).toEqualTypeOf<string>();
});
// @ts-expect-error Handlers require a concrete constructor.
pluginHost.handleTyped(TextBase, () => {});
// @ts-expect-error A specialized abstract base is still abstract.
pluginHost.handleTypedOnce(BusEvent<number, "calculate", string>, () => "bad");
// @ts-expect-error Erased constructors cannot guarantee one result type.
pluginHost.handleTyped(Calculate as EventClass<AnyBusEvent>, () => "bad");
// @ts-expect-error Wrong payload for a handler.
typed.handleTypedOnce(Calculate, (text: string) => text.length);
// @ts-expect-error Unrelated classes cannot register handlers.
typed.handleTyped(Started, () => {});
// @ts-expect-error A read-only view cannot supply results.
view.handleTyped(DraftSaved, () => {});
// @ts-expect-error A read-only view cannot supply one-time results.
view.handleTypedOnce(DraftSaved, () => {});
class GenericTask<R> extends BusEvent<number, "task", R> {}
// @ts-expect-error All specializations share one runtime prototype.
pluginHost.handleTyped(GenericTask<string>, () => "wrong");
// @ts-expect-error Unspecialized generic results are unknown.
pluginHost.handleTypedOnce(GenericTask, () => "wrong");
class NumberTask extends GenericTask<number> {}
pluginHost.handleTyped(NumberTask, (n) => n * 2);
declare const eitherTask: typeof Calculate | typeof Valid;
// @ts-expect-error Narrow the constructor before choosing a result for unrelated classes.
typed.handleTyped(eitherTask, () => 1);
