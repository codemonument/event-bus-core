import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { it, expect } from "vite-plus/test";
import { releaseState, jsrManifest, type Metadata } from "./release-state.ts";

const config = { name: "@codemonument/event-bus-core", version: "3.0.0" };
const manifest = { "/mod.ts": { size: 7, checksum: "sha256-example" } };
const integrity = "sha512-example";
const registry = (jsr: Metadata, npm: Metadata) => async (url: string) =>
  url.startsWith("https://jsr.io/") ? jsr : npm;

it("resumes a partial release only when the published files match", async () => {
  expect(await releaseState(config, manifest, integrity, registry(null, null))).toEqual({
    jsr: true,
    npm: true,
  });
  expect(
    await releaseState(config, manifest, integrity, registry(null, { dist: { integrity } })),
  ).toEqual({
    jsr: true,
    npm: false,
  });
  expect(await releaseState(config, manifest, integrity, registry({ manifest }, null))).toEqual({
    jsr: false,
    npm: true,
  });
  expect(
    await releaseState(
      config,
      manifest,
      integrity,
      registry({ manifest }, { dist: { integrity } }),
    ),
  ).toEqual({ jsr: false, npm: false });
  await expect(
    releaseState(config, manifest, integrity, registry({ manifest: {} }, null)),
  ).rejects.toThrow("JSR contents differ");
  await expect(
    releaseState(config, manifest, integrity, registry(null, { dist: { integrity: "other" } })),
  ).rejects.toThrow("npm tarball differs");
});

it("expands JSR self subpaths and external imports before comparing bytes", async () => {
  const text = (await readFile("packages/transport/examples/node.mjs", "utf8")).replace(
    '"@codemonument/event-bus-transport/node"',
    '"jsr:@codemonument/event-bus-transport@^3.0.0/node"',
  );
  const cfg = {
    name: "@codemonument/event-bus-transport",
    version: "3.0.0",
    exports: { "./node": "./node.ts" },
    publish: { include: ["examples/node.mjs", "lib/transport.ts"] },
    imports: { "@codemonument/event-bus-core": "jsr:@codemonument/event-bus-core@^3.0.0" },
  };
  const files = await jsrManifest("packages/transport", cfg);
  const external = (await readFile("packages/transport/lib/transport.ts", "utf8")).replace(
    '"@codemonument/event-bus-core"',
    '"jsr:@codemonument/event-bus-core@^3.0.0"',
  );
  for (const [key, source] of [
    ["/examples/node.mjs", text],
    ["/lib/transport.ts", external],
  ]) {
    expect(files[key]).toEqual({
      size: Buffer.byteLength(source),
      checksum: "sha256-" + createHash("sha256").update(source).digest("hex"),
    });
  }
});
