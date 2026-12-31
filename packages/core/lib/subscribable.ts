/// <reference lib="esnext.disposable" preserve="true" />

/** Stop receiving values from a subscription. */
export type Unsubscribe = () => void;

/** Call directly or let a using declaration release the registration. */
export interface Subscription extends Disposable {
  (): void;
}

export interface SubscribeOptions {
  /** Stop delivery on abort. An already aborted signal skips registration. */
  signal?: AbortSignal;
}

/** A synchronous push source. Each subscription owns its cleanup function. */
export interface Subscribable<T> {
  subscribe(listener: (value: T) => void, options?: SubscribeOptions): Unsubscribe;
}
