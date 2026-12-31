import type { Subscription, Unsubscribe } from "./subscribable.ts";

/** Attach disposal to a fresh, idempotent cleanup function without wrapping it. */
export function subscription(off: Unsubscribe): Subscription {
  const handle = off as Subscription;
  if (Symbol.dispose) handle[Symbol.dispose] = off;
  return handle;
}
