import { readFile } from "node:fs/promises";

const tag = process.env.GITHUB_REF_NAME;
const target = ["rxjs", "transport"].find((name) => tag?.startsWith(name + "-")) ?? "core";
const adapter = target !== "core";
const load = async (name: string) =>
  JSON.parse(await readFile(`packages/${target}/${name}.json`, "utf8"));
const pkg = await load("package");
const jsr = await load(adapter ? "deno" : "jsr");
const expected = adapter ? `${target}-${pkg.version}` : pkg.version;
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
  const dependency = target === "rxjs" ? "rxjs" : "@standard-schema/spec";
  const range = pkg.peerDependencies[dependency] ?? pkg.dependencies[dependency];
  if (
    jsr.imports[name] !== `jsr:${name}@${pkg.peerDependencies[name]}` ||
    jsr.imports[dependency] !== `npm:${dependency}@${range}`
  ) {
    throw new Error("Adapter imports must match npm peer ranges");
  }
}
console.log(`target=${target}`);
