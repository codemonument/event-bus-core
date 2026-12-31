import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";

// Check the published entry point as a browser consumer would import it.
for (const name of [
  "createEventCodec",
  "withTransport",
  "messagePortTransport",
  "EventBus",
  "defineEvent",
  "createChannel",
  "toAsyncIterable",
  "toReadableStream",
  "withRxJS",
  "toObservable",
  "EventBusRxJS",
]) {
  const transport = ["createEventCodec", "withTransport", "messagePortTransport"].includes(name);
  const adapter = ["withRxJS", "toObservable", "EventBusRxJS"].includes(name);
  const entry = process.cwd() + "/consumer.mjs";
  const result = await build({
    configFile: false,
    logLevel: "error",
    plugins: [
      {
        name: "consumer",
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) =>
          id === entry
            ? `export { ${name} } from "./packages/${transport ? "transport" : adapter ? "rxjs" : "core"}/dist/mod.mjs";`
            : null,
      },
    ],
    build: {
      write: false,
      lib: { entry, formats: ["es"] },
    },
  });
  assert.ok(Array.isArray(result));
  const { output } = result[0];
  const chunks = output.filter((file) => file.type === "chunk");
  const modules = chunks.flatMap((chunk) => chunk.moduleIds);
  assert.ok(chunks.some((chunk) => chunk.exports.includes(name)));
  assert.equal(
    modules.some((id) => id.includes("/rxjs/")),
    adapter,
  );
  assert.equal(
    modules.some((id) => id.includes("/transport/")),
    transport,
  );
  if (transport) {
    const code = chunks.map((chunk) => chunk.code).join("");
    assert.doesNotMatch(code, /node:|standard-schema|valibot|from "zod"/);
    if (name === "createEventCodec") assert.doesNotMatch(code, /QUEUE_OVERFLOW|messageerror/);
  }
  console.log(name, gzipSync(chunks.map((chunk) => chunk.code).join("")).length, "bytes gzip");
}
