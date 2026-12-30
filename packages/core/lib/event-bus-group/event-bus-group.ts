import type { Subscribable, SubscribeOptions, Unsubscribe } from "../subscribable.ts";
import type { AnyBusEvent } from "../event-bus/bus-event.base.ts";
import { defaultErrorCallback, type EventGroupErrorCallback } from "./event-group-callback.type.ts";

/** Collect registrations on one event source for joint cleanup. */
export class EventBusGroup<Allowed extends AnyBusEvent = AnyBusEvent> {
  private subscriptions = new Set<Unsubscribe>();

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
    options?: SubscribeOptions & {
      callbackContext?: unknown;
      errorCallback?: EventGroupErrorCallback;
    },
  ): void {
    // Manage abort here so sources with only subscribe(listener) also work.
    const signal = options?.signal;
    if (signal?.aborted) return;
    const callCtx = options?.callbackContext ?? null;
    const off = this.bus.subscribe((event) => {
      if (signal?.aborted || !(event instanceof typeFilter)) return;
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
    const remove = () => {
      if (!this.subscriptions.delete(remove)) return;
      signal?.removeEventListener("abort", remove);
      off();
    };
    this.subscriptions.add(remove);
    // A synchronous source may have aborted inside subscribe().
    if (signal?.aborted) remove();
    else signal?.addEventListener("abort", remove, { once: true });
  }

  public unsubscribeAll(): void {
    const snapshot = [...this.subscriptions];
    for (const off of snapshot) off();
  }
}
