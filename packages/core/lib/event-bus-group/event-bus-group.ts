import type { Subscribable, Unsubscribe } from "../subscribable.ts";
import type { AnyBusEvent } from "../event-bus/bus-event.base.ts";
import { defaultErrorCallback, type EventGroupErrorCallback } from "./event-group-callback.type.ts";

/** Collect registrations on one event source for joint cleanup. */
export class EventBusGroup<Allowed extends AnyBusEvent = AnyBusEvent> {
  private subscriptions: Unsubscribe[] = [];

  constructor(
    private bus: Subscribable<Allowed>,
    private eventGroupErrorCallback: EventGroupErrorCallback = defaultErrorCallback,
  ) {}

  /**
   * Replaces the default error callback function with a custom one
   */
  public setDefaultErrorCallback(callback: EventGroupErrorCallback): void {
    this.eventGroupErrorCallback = callback;
  }

  public on<E extends Allowed>(
    typeFilter: abstract new (...args: never[]) => E,
    callback: (payload: E["payload"]) => void,
    options?: {
      callbackContext?: unknown;
      errorCallback?: EventGroupErrorCallback;
    },
  ): void {
    const callCtx = options?.callbackContext ?? null;
    const off = this.bus.subscribe((event) => {
      if (!(event instanceof typeFilter)) return;
      try {
        callback.call(callCtx, event.payload);
      } catch (error) {
        if (options?.errorCallback) {
          options.errorCallback.call(callCtx, error);
          return;
        }

        this.eventGroupErrorCallback.call(callCtx, error);
      }
    });
    this.subscriptions.push(off);
  }

  public unsubscribeAll(): void {
    for (const off of this.subscriptions.splice(0)) off();
  }
}
