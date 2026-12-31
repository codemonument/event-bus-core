import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { on, once } from "node:events";
import { chromium } from "playwright";
import {
  exchangeWithThread,
  exchangeWithChild,
} from "../packages/transport/examples/node-client.mjs";

assert.equal(await exchangeWithThread(), "hello");
assert.equal(await exchangeWithChild(), "hello");
console.log("Node worker and child IPC passed");

const assets = new Map();
for (const path of [
  "packages/transport/examples/client.mjs",
  "packages/transport/examples/service-worker.mjs",
  "packages/transport/examples/worker.mjs",
  "packages/transport/examples/events.mjs",
  "packages/core/dist/mod.mjs",
  "packages/transport/dist/mod.mjs",
]) {
  // Resolve the example's two bare imports for module workers without import maps.
  const source = await readFile(path, "utf8");
  assets.set(
    "/" + path,
    path.includes("/examples/")
      ? source
          .replaceAll('"@codemonument/event-bus-core"', '"/packages/core/dist/mod.mjs"')
          .replaceAll('"@codemonument/event-bus-transport"', '"/packages/transport/dist/mod.mjs"')
      : source,
  );
}
const server = createServer((request, response) => {
  if (request.url === "/packages/transport/examples/") {
    response
      .writeHead(200, { "Content-Type": "text/html" })
      .end("<!doctype html><title>Transport test</title>");
  } else if (assets.has(request.url)) {
    response.writeHead(200, { "Content-Type": "text/javascript" }).end(assets.get(request.url));
  } else response.writeHead(404).end();
});
const browser = await chromium.launch();
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const page = await browser.newPage();
  const session = await page.context().newCDPSession(page);
  await session.send("ServiceWorker.enable");
  page.on("pageerror", (error) => console.error(error));
  await page.goto(`http://127.0.0.1:${server.address().port}/packages/transport/examples/`);
  const scriptURL = new URL("./service-worker.mjs", page.url()).href;
  await using updates = on(session, "ServiceWorker.workerVersionUpdated");
  async function waitForWorker(state, versionId) {
    for (;;) {
      const [{ versions }] = (await updates.next()).value;
      const match = versions.find(
        (worker) =>
          worker.scriptURL === scriptURL &&
          worker.status === "activated" &&
          worker.runningStatus === state &&
          (versionId === undefined || worker.versionId === versionId),
      );
      if (match) return match.versionId;
    }
  }
  let version;
  await page.exposeFunction("stopWorkers", async () => {
    version = await waitForWorker("running");
    await session.send("ServiceWorker.stopAllWorkers");
    await waitForWorker("stopped", version);
  });
  await page.exposeFunction("waitForRestart", () => {
    assert.ok(version, "Service worker stop was never requested");
    return waitForWorker("running", version);
  });
  const result = await page.evaluate(() =>
    Promise.race([
      new Promise((_, reject) => setTimeout(() => reject(new Error("Worker timeout")), 10000)),
      (async () => {
        const {
          exchangeWithServiceWorker,
          exchangeWithWorker,
          exchangeOverPorts,
          exchangeOverBroadcast,
        } = await import("./client.mjs");
        const results = [
          await exchangeWithWorker(),
          await exchangeOverPorts(),
          await exchangeOverBroadcast(crypto.randomUUID()),
        ];
        results.push(...(await exchangeWithServiceWorker(globalThis.stopWorkers)));
        await globalThis.waitForRestart();
        return results;
      })(),
    ]),
  );
  assert.deepEqual(result, ["hello", "hello", "hello", "ready", "hello", "ready", "hello"]);
  console.log(
    "Chromium worker, ports, BroadcastChannel, service worker restart and port reconnection passed",
  );
} finally {
  await browser.close();
  server.close();
}
