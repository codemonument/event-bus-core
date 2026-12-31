import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

for (const [dir, config] of [
  ["core", "jsr.json"],
  ["rxjs", "deno.json"],
  ["transport", "deno.json"],
]) {
  const path = `packages/${dir}/`;
  const pkg = JSON.parse(await readFile(path + "package.json", "utf8"));
  const jsr = JSON.parse(await readFile(path + config, "utf8"));

  if (pkg.name !== jsr.name || !pkg.version) {
    throw new Error(`Expected matching package names and a package.json version in ${path}`);
  }
  jsr.version = pkg.version;
  if (dir !== "core") {
    const core = "@codemonument/event-bus-core";
    jsr.imports[core] = `jsr:${core}@${pkg.peerDependencies[core]}`;
    const dependency = dir === "rxjs" ? "rxjs" : "@standard-schema/spec";
    const range = pkg.peerDependencies[dependency] ?? pkg.dependencies[dependency];
    jsr.imports[dependency] = `npm:${dependency}@${range}`;
  }
  await writeFile(path + config, JSON.stringify(jsr));
  execFileSync("intent", ["maintainer", "validate", "skills", "--set-version", pkg.version], {
    cwd: path,
    stdio: "inherit",
  });
}
