import { readFile, writeFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const jsr = JSON.parse(await readFile("jsr.json", "utf8"));

if (pkg.name !== jsr.name || !pkg.version) {
  throw new Error("Expected matching package names and a package.json version");
}

jsr.version = pkg.version;
await writeFile("jsr.json", JSON.stringify(jsr));
