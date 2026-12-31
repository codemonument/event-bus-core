/**
 * When P = void, resulting type MUST be void, otherwise typescript forces the user
 * to input a payload param when instantiating a child class of BusEvent.
 *
 * Used in the constructor of BusEvent to signify that a class might take an argument for payload data.
 *
 * Caution: do not use 'never' instead of 'void' to even forbid passing "undefined" explicitly,
 * since this forces users to input something here:
 * class PlainEvent extends BusEvent<void>{}
 * const event = new PlainEvent(~~~); // <- this is not allowed, since undefined is not assignable to never
 */
export type EventualPayload<P> = P extends void ? void : P;

/**
 * I am the base-class for all of the events that this application pushes onto the
 * EventBus. The only guarantee that this class makes is a read-only property called `type`.
 *
 * This class has been called 'Event' in original Article.
 *
 * It also allows for a payload being passed into into it.
 * Can be disabled when not needed by simply using it with `void` as the type argument:
 *
 * class EventWithoutPayload extends BusEvent<void> {}
 *
 * CAUTION: If you define two Events with no payload, the typings are not enough to distinguish between them
 *          for defining TAllowedEvents on EventBus.
 *          You need to use a brand to allow TS to distinguish between them.
 *
 * @example
 * ```ts ignore
 * class MyEvent extends BusEvent<void> {}
 * class MyOtherEvent extends BusEvent<void> {}
 *
 * const event = new MyEvent();
 * const otherEvent = new MyOtherEvent();
 *
 * const ebus = new EventBus<MyEvent>();
 * ebus.emit(otherEvent); // this should not be allowed, since MyEvent and MyOtherEvent are not the same type,
 *                           but TS treats them as the same type here, because they both extend BusEvent<void>
 *
 * TO AVOID THIS: Use branding to distinguish between the two events.
 *
 * class MyEvent extends BusEvent<void, "MyEvent"> {}
 * class MyOtherEvent extends BusEvent<void, "MyOtherEvent"> {}
 *
 * const event = new MyEvent();
 * const otherEvent = new MyOtherEvent();
 *
 * const ebus = new EventBus<MyEvent>();
 * ebus.emit(otherEvent); // this should now be allowed, since MyEvent and MyOtherEvent are now different types
 * ```
 */
export abstract class BusEvent<TPayload, TBrand = unknown, TResult = void> {
  // This property will be filled with the name of the class extending this base
  public readonly type: string = this.constructor.name;
  declare protected readonly __brand: TBrand;
  // Invariant so subclasses cannot narrow the result of inherited listeners.
  declare protected readonly __result: (result: TResult) => TResult;
  constructor(public readonly payload: EventualPayload<TPayload>) {}
}

/**
 * Allows to extract the first and single type param of BusEvent.
 * More Infos:
 * https://stackoverflow.com/questions/70472192/extract-first-generic-argument-from-type
 */
export type ExtractGenericArgument<T> =
  T extends BusEvent<infer TPayload, unknown, any> ? TPayload : unknown;

/**
 * Simplified ExtractGenericArgument<eventType> expression, basically just an alias
 *
 * @example
 * ```ts ignore
 *
 * class StringBusEvent extends BusEvent<string> {}
 * payloadOf<StringBusEvent> // => string
 * ```
 */
export type payloadOf<eventType> = ExtractGenericArgument<eventType>;

/** Any event, erasing payload, brand and the invariant result parameter. */
export type AnyBusEvent = BusEvent<unknown, unknown, any>;

/** The resolved result declared by an event class. */
export type ResultOf<E extends AnyBusEvent> =
  E extends BusEvent<unknown, unknown, infer R> ? R : never;

/** For instanceof routing, including abstract bases and arbitrary constructor arguments. */
export type EventClass<E extends AnyBusEvent> = abstract new (...args: never[]) => E;

/** A concrete event constructible from its payload alone. A void payload may be omitted. */
export interface NewableBusEvent<E extends AnyBusEvent> {
  new (payload: E["payload"]): E;
}
