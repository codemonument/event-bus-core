import { readFile } from "node:fs/promises";

const tag = process.env.GITHUB_REF_NAME;
const adapter = tag?.startsWith("rxjs-");
const target = adapter ? "rxjs" : "core";
const load = async (name) => JSON.parse(await readFile(`packages/${target}/${name}.json`, "utf8"));
const pkg = await load("package");
const jsr = await load(adapter ? "deno" : "jsr");
const expected = adapter ? `rxjs-${pkg.version}` : pkg.version;
if (
  tag !== expected ||
  pkg.name !== jsr.name ||
  pkg.version !== jsr.version ||
  pkg.version === "0.0.0"
) {
  throw new Error("Tag and both package manifests must match a release version");
}
if (adapter) {
  const name = "@codemonument/event-bus-core";
  if (
    jsr.imports[name] !== `jsr:${name}@${pkg.peerDependencies[name]}` ||
    jsr.imports.rxjs !== `npm:rxjs@${pkg.peerDependencies.rxjs}`
  ) {
    throw new Error("Adapter imports must match npm peer ranges");
  }
}
console.log(`target=${target}`);
