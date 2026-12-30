import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";

// Check the published entry point as a browser consumer would import it.
for (const name of [
  "EventBus",
  "defineEvent",
  "EventBusGroup",
  "createChannel",
  "toAsyncIterable",
  "toReadableStream",
  "withRxJS",
  "toObservable",
  "EventBusRxJS",
]) {
  const adapter = ["withRxJS", "toObservable", "EventBusRxJS"].includes(name);
  const entry = process.cwd() + "/consumer.mjs";
  const [{ output }] = await build({
    configFile: false,
    logLevel: "error",
    plugins: [
      {
        name: "consumer",
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) =>
          id === entry
            ? `export { ${name} } from "./packages/${adapter ? "rxjs" : "core"}/dist/mod.mjs";`
            : null,
      },
    ],
    build: {
      write: false,
      lib: { entry, formats: ["es"] },
    },
  });
  const chunks = output.filter((file) => file.type === "chunk");
  const modules = chunks.flatMap((chunk) => chunk.moduleIds);
  assert.ok(chunks.some((chunk) => chunk.exports.includes(name)));
  assert.equal(
    modules.some((id) => id.includes("/rxjs/")),
    adapter,
  );
  console.log(name, gzipSync(chunks.map((chunk) => chunk.code).join("")).length, "bytes gzip");
}
