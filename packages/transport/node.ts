import type { EventMessage } from "./lib/codec.ts";
import type { TransportEndpoint } from "./lib/transport.ts";

interface Source {
  on(name: "message" | "messageerror", listener: (message: unknown) => void): unknown;
  off(name: "message" | "messageerror", listener: (message: unknown) => void): unknown;
}
function subscribe(source: Source): TransportEndpoint["subscribe"] {
  return (listener, { signal, onError } = {}) => {
    const read = (message: unknown) => listener(message);
    function off() {
      source.off("message", read);
      if (onError) source.off("messageerror", onError);
      signal?.removeEventListener("abort", off);
    }
    if (!signal?.aborted) {
      source.on("message", read);
      if (onError) source.on("messageerror", onError);
      signal?.addEventListener("abort", off, { once: true });
    }
    return off;
  };
}
export function nodeWorkerTransport(
  worker: Source & { postMessage(message: unknown): void },
): TransportEndpoint {
  return {
    send(message) {
      worker.postMessage(message);
    },
    subscribe: subscribe(worker),
  };
}
export function nodeIpcTransport(
  peer: Source & {
    send?: (message: EventMessage, callback: (error: Error | null) => void) => boolean;
  },
): TransportEndpoint {
  return {
    send(message) {
      return new Promise<void>((resolve, reject) => {
        if (!peer.send) throw new Error("Missing IPC channel");
        peer.send(message, (error) => (error ? reject(error) : resolve()));
      });
    },
    subscribe: subscribe(peer),
  };
}
