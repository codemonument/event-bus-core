# Choose the narrowest boundary

| Peer | Adapter | Ownership |
| --- | --- | --- |
| Browser MessagePort | messagePortTransport(port) | Starts the port. Caller closes it. |
| Dedicated Web Worker | workerTransport(worker) and workerTransport(self) inside | Caller terminates the worker. |
| Service Worker | messagePortTransport on both ends | Transfer one port at setup. See [handshake](service-workers.md). |
| Tabs or contexts on a named BroadcastChannel | broadcastChannelTransport(channel) | Caller closes the channel. Every subscriber can receive messages. |
| Node Worker or parentPort | nodeWorkerTransport from the /node export | Caller terminates the worker. |
| Node fork or process with IPC | nodeIpcTransport from /node | Caller manages disconnect and exit. |

For an application-owned protocol, start with the [WebSocket template](websocket-template.md)
or [byte stream template](stream-template.md). Both are design guides for custom endpoints.

Find the runnable pairs under `examples/` in the installed transport package.
Start at `client.mjs` for browser links or `node-client.mjs` for threads and IPC.
Both import the shared registrations in `events.mjs`.

Use a dedicated channel for this protocol. For mixed traffic, filter by protocol and
peer identity in a [custom endpoint](custom-endpoints.md) before calling the listener.
On a shared bus, select classes through the codec. For separate inbound and outbound
allowlists, use one-way links with disjoint event sets. Overlap can echo across links.
Use a dedicated peer per connection when origins matter.
