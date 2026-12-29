/** Stop receiving values from a subscription. */
export type Unsubscribe = () => void;

/** A synchronous push source. Each subscription owns its cleanup function. */
export interface Subscribable<T> {
  subscribe(listener: (value: T) => void): Unsubscribe;
}
