/** Stop receiving values from a subscription. */
export type Unsubscribe = () => void;

export interface SubscribeOptions {
  /** Stop delivery on abort. An already aborted signal skips registration. */
  signal?: AbortSignal;
}

/** A synchronous push source. Each subscription owns its cleanup function. */
export interface Subscribable<T> {
  subscribe(listener: (value: T) => void, options?: SubscribeOptions): Unsubscribe;
}
