import type { TransportEndpoint } from "./transport.ts";

interface Target extends EventTarget {
  postMessage(message: unknown): void;
}
function endpoint(target: Target, start?: () => void): TransportEndpoint {
  return {
    send(message) {
      target.postMessage(message);
    },
    subscribe(listener, { signal, onError } = {}) {
      const read = (event: Event) => listener((event as MessageEvent).data);
      const fail = (event: Event) => onError?.(event);
      function off() {
        target.removeEventListener("message", read);
        target.removeEventListener("messageerror", fail);
        signal?.removeEventListener("abort", off);
      }
      if (!signal?.aborted) {
        target.addEventListener("message", read);
        target.addEventListener("messageerror", fail);
        signal?.addEventListener("abort", off, { once: true });
        try {
          start?.();
        } catch (error) {
          off();
          throw error;
        }
      }
      return off;
    },
  };
}
export function messagePortTransport(port: Target & { start(): void }): TransportEndpoint {
  return endpoint(port, () => port.start());
}
export function workerTransport(worker: Target): TransportEndpoint {
  return endpoint(worker);
}
export function broadcastChannelTransport(channel: Target): TransportEndpoint {
  return endpoint(channel);
}
