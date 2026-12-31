import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { deepStrictEqual } from "node:assert/strict";
import { execFileSync } from "node:child_process";

// Mirror JSR's expansion of static imports in the files we publish.
// Unknown transformations must fail closed on a retry.
export async function jsrManifest(dir, config) {
  const manifest = {};
  const imports = { ...config.imports, [config.name]: `jsr:${config.name}@^${config.version}` };
  for (const key of Object.keys(config.exports)) {
    if (key.startsWith("./"))
      imports[config.name + key.slice(1)] = imports[config.name] + key.slice(1);
  }
  async function visit(file) {
    const path = join(dir, file);
    if ((await stat(path)).isDirectory()) {
      for (const child of await readdir(path)) await visit(file + "/" + child);
      return;
    }
    let bytes = await readFile(path);
    if (/\.(ts|mjs)$/.test(file)) {
      bytes = Buffer.from(
        bytes
          .toString()
          .replace(/(from ")([^"]+)"/g, (original, prefix, name) =>
            Object.hasOwn(imports, name) ? prefix + imports[name] + '"' : original,
          ),
      );
    }
    manifest["/" + file] = {
      size: bytes.length,
      checksum: "sha256-" + createHash("sha256").update(bytes).digest("hex"),
    };
  }
  for (const file of config.publish.include) await visit(file);
  return manifest;
}

async function lookup(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

export async function releaseState(config, manifest, integrity, get = lookup) {
  const { name, version } = config;
  const jsr = await get(`https://jsr.io/${name}/${version}_meta.json`);
  if (jsr !== null) deepStrictEqual(jsr.manifest, manifest, "JSR contents differ from this tag");
  const npm = await get(`https://registry.npmjs.org/${name.replace("/", "%2f")}/${version}`);
  if (npm !== null)
    deepStrictEqual(npm.dist.integrity, integrity, "npm tarball differs from this tag");
  return { jsr: jsr === null, npm: npm === null };
}

if (import.meta.main) {
  const config = JSON.parse(await readFile(process.argv[2], "utf8"));
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--ignore-scripts", "--json"], { encoding: "utf8" }),
  );
  if (!pack.integrity || pack.name !== config.name || pack.version !== config.version)
    throw new Error("Unexpected npm package");
  const state = await releaseState(config, await jsrManifest(".", config), pack.integrity);
  console.log("jsr=" + state.jsr);
  console.log("npm=" + state.npm);
}
