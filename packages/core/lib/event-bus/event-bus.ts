import { RoutingIndex } from "./routing-index.ts";
import { createRoutedChannel, type ChannelOptions } from "../channel.ts";
import type { Subscribable, SubscribeOptions, Subscription } from "../subscribable.ts";
import type { AnyBusEvent, BusEvent, EventClass, ResultOf } from "./bus-event.base.ts";
import type { EmitSettledOptions, SettledResult, Collector } from "./settled.ts";
export type { EmitSettledOptions, SettledResult } from "./settled.ts";

type ConcreteEvent<E extends AnyBusEvent> = { new (...args: never[]): E; readonly prototype: E };

// A specialized generic constructor still shares its prototype with every
// other specialization. Require a concrete class with a fixed result type.
// The invariant result also rejects constructor unions with different results.
type Handler<C extends ConcreteEvent<AnyBusEvent>, R = ResultOf<C["prototype"]>> = unknown extends R
  ? never
  : InstanceType<C> extends BusEvent<unknown, unknown, R>
    ? (payload: InstanceType<C>["payload"]) => R | PromiseLike<R>
    : never;

/** Subscription-only view of a bus for consumers that should not emit events. */
export interface ReadonlyEventBus<Allowed extends AnyBusEvent = AnyBusEvent> extends Pick<
  EventBus<Allowed>,
  "subscribe" | "on" | "once"
> {}

export interface EventBusOptions<T = AnyBusEvent> extends ChannelOptions<T> {
  /** Opt in to prototype indexing for buses with many distinct event classes. */
  routing?: "linear" | "adaptive";
}

/** Synchronous event bus. Nested emissions run after the current event's listeners. */
export class EventBus<Allowed extends AnyBusEvent = AnyBusEvent> implements Subscribable<Allowed> {
  private readonly events;

  constructor(options?: EventBusOptions<Allowed>) {
    this.events = createRoutedChannel<Allowed>(
      options,
      options?.routing === "adaptive" ? new RoutingIndex<Allowed>() : undefined,
    );
  }

  emit(event: Allowed): void {
    this.events.emit(event);
  }

  /** Await exact-class handlers without blocking FIFO dispatch. */
  emitSettled<E extends Allowed>(
    event: E,
    options?: EmitSettledOptions,
  ): Promise<SettledResult<Awaited<ResultOf<E>>>[]> {
    return this.events.emitSettled(event, options) as Promise<
      SettledResult<Awaited<ResultOf<E>>>[]
    >;
  }

  /** Count all active observers and handlers across event classes. */
  listenerCount(): number {
    return this.events.listenerCount();
  }

  /** Receive full events, including their class and payload. */
  subscribe(listener: (event: Allowed) => void, options?: SubscribeOptions): Subscription {
    return this.events.subscribe(listener, options);
  }

  /** Receive payloads of matching events, including subclass instances. */
  on<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: NoInfer<E>["payload"]) => void,
    options?: SubscribeOptions,
  ): Subscription {
    const match = (event: Allowed) => {
      if (event instanceof type) return listener(event.payload);
    };
    return this.events.subscribe(match, options, type);
  }

  /** Unsubscribe before invoking the first matching callback. */
  once<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: NoInfer<E>["payload"]) => void,
    options?: SubscribeOptions,
  ): Subscription {
    const off = this.on(
      type,
      (payload) => {
        off();
        return listener(payload);
      },
      options,
    );
    return off;
  }

  /** Handle only direct instances of this class. Both emission methods invoke handlers. */
  handleTyped<C extends ConcreteEvent<Allowed>>(
    type: C,
    handler: Handler<NoInfer<C>>,
    options?: SubscribeOptions,
  ): Subscription {
    return this.registerHandler(type, handler, false, options);
  }

  /** Unsubscribe before handling the first exact match, including a plain emit. */
  handleTypedOnce<C extends ConcreteEvent<Allowed>>(
    type: C,
    handler: Handler<NoInfer<C>>,
    options?: SubscribeOptions,
  ): Subscription {
    return this.registerHandler(type, handler, true, options);
  }

  private registerHandler<C extends ConcreteEvent<Allowed>>(
    type: C,
    handler: Handler<C>,
    once: boolean,
    options?: SubscribeOptions,
  ): Subscription {
    const prototype = type.prototype;
    const match = (event: Allowed, collector?: Collector) => {
      if (Object.getPrototypeOf(event) !== prototype) return;
      if (once) off();
      if (collector) return collector.run(() => handler(event.payload));
      return handler(event.payload);
    };
    const off = this.events.subscribe(match, options, type);
    return off;
  }
}
