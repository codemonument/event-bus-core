import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: ["core", "rxjs"].map((name) => ({
    entry: [`packages/${name}/mod.ts`],
    outDir: `packages/${name}/dist`,
    format: ["esm"] as const,
    dts: true,
    deps: { neverBundle: ["@codemonument/event-bus-core", "rxjs"] },
  })),
  test: {
    alias: {
      "@codemonument/event-bus-core": fileURLToPath(
        new URL("./packages/core/mod.ts", import.meta.url),
      ),
    },
  },
  fmt: { ignorePatterns: ["**/dist/**", "*.md"] },
  lint: {
    options: { typeAware: true, typeCheck: true },
    // check:package compiles these against the packed artifacts with tsc.
    ignorePatterns: ["**/dist/**", "scripts/consumer.mts", "scripts/consumer-rxjs.mts"],
  },
});
