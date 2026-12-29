import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: { entry: ["mod.ts"], format: ["esm"], dts: true },
  fmt: { ignorePatterns: ["playground/**", "dist/**", "*.md"] },
  lint: { ignorePatterns: ["playground/**", "dist/**"] },
});
