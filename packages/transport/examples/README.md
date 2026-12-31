# Transport round trips

Each example sends a Ping and waits for a Pong carrying the same string.
[events.mjs](events.mjs) contains the codec, responder and exchange function.

| Integration | Caller | Peer |
| --- | --- | --- |
| MessageChannel | [exchangeOverPorts](client.mjs) | Second port in the same function |
| BroadcastChannel | [exchangeOverBroadcast](client.mjs) | Second channel with the same name |
| Dedicated Web Worker | [exchangeWithWorker](client.mjs) | [worker.mjs](worker.mjs) |
| Service Worker | [exchangeWithServiceWorker](client.mjs) | [service-worker.mjs](service-worker.mjs) |
| Node worker thread | [exchangeWithThread](node-client.mjs) | [node.mjs](node.mjs) via parentPort |
| Node child process | [exchangeWithChild](node-client.mjs) | [node.mjs](node.mjs) via process IPC |

In the repository, run `bunx playwright install --only-shell chromium` once,
then `bun run test:transport` to build and exercise all six integrations.
The test stops the Service Worker before reconnecting through a fresh port.

With the npm packages installed, run the Node pair on Node 24.2+ with
`node node_modules/@codemonument/event-bus-transport/examples/node-client.mjs`.
Both examples print hello.

For a browser app, copy the browser modules into your project. Resolve the
two package imports in both page and worker builds. Serve the module Service
Worker as `./service-worker.mjs` beside the page on localhost or HTTPS.
Call the functions from the page module after loading the client.

```js
import {
  exchangeOverPorts, exchangeOverBroadcast, exchangeWithWorker, exchangeWithServiceWorker,
} from "./client.mjs";

console.log(await exchangeOverPorts());
console.log(await exchangeOverBroadcast(crypto.randomUUID()));
console.log(await exchangeWithWorker());
console.log(await exchangeWithServiceWorker());
```

The service example exchanges a ready message and a reply twice. To test
restart recovery, pass a callback that stops the worker between exchanges.
The application decides when to reconnect. Use an isolated development origin
because the worker registration persists after the ports close.
