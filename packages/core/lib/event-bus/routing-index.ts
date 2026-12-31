import type { Collector } from "./settled.ts";
const threshold = 16;
// Fall back to the full snapshot for unusually deep or cyclic proxy chains.
const maxDepth = 64;

type Key = object | null;
export type Listener<T> = (value: T, collector?: Collector) => unknown;

interface Entry<T> {
  listener: Listener<T>;
  order: number;
}

// null is the unconditional bucket for raw listeners and custom instanceof.
// Inspect descriptors so a Symbol.hasInstance getter only runs at delivery.
function prototypeKey(type?: object): Key {
  if (!type) return null;
  try {
    let ctor: object | null = type;
    for (let depth = 0; ctor && depth < maxDepth; depth++) {
      const descriptor = Object.getOwnPropertyDescriptor(ctor, Symbol.hasInstance);
      if (descriptor) {
        if (descriptor.value !== Function.prototype[Symbol.hasInstance]) return null;
        const key: unknown = Object.getOwnPropertyDescriptor(type, "prototype")?.value;
        return typeof key === "object" ? key : null;
      }
      ctor = Object.getPrototypeOf(ctor);
    }
  } catch {
    // Exotic constructors still get the normal instanceof check at delivery.
  }
  return null;
}

export class RoutingIndex<T> {
  private readonly buckets = new Map<Key, Set<Entry<T>>>();
  private order = 0;

  add(listener: Listener<T>, type?: object): () => void {
    const key = prototypeKey(type);
    const entry = { listener, order: this.order++ };
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = new Set()));
    bucket.add(entry);
    return () => {
      bucket.delete(entry);
      if (!bucket.size) this.buckets.delete(key);
    };
  }

  snapshot(event: T): Listener<T>[] | undefined {
    if (this.buckets.size - Number(this.buckets.has(null)) < threshold) return;
    const matches: Entry<T>[] = [];
    let proto: unknown = event;
    try {
      // Include null last to collect unconditional registrations.
      for (let depth = 0; depth < maxDepth; depth++) {
        const key: Key = Object.getPrototypeOf(proto);
        const bucket = this.buckets.get(key);
        if (bucket) for (const entry of bucket) matches.push(entry);
        if (!key) return matches.sort((a, b) => a.order - b.order).map((entry) => entry.listener);
        proto = key;
      }
    } catch {
      // Let each instanceof check report its own error through the channel.
    }
    return;
  }
}
