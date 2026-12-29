import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["packages/core/mod.ts"],
    outDir: "packages/core/dist",
    format: ["esm"],
    dts: true,
  },
  fmt: { ignorePatterns: ["playground/**", "**/dist/**", "*.md"] },
  lint: { ignorePatterns: ["playground/**", "**/dist/**"] },
});
