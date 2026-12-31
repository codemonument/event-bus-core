import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Glob } from "bun";

function run(command: string, ...args: string[]) {
  execFileSync(command, args, { stdio: "inherit" });
}

function project(dir: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, type: "module" }));
}

const options = ["--strict", "--module", "NodeNext", "--target", "ES2022"];
function compile(dir: string, ...args: string[]) {
  run("tsc", "--ignoreConfig", ...options, "--outDir", join(dir, "out"), ...args);
}

const consumer = mkdtempSync(join(tmpdir(), "event-bus."));
const modules = join(consumer, "node_modules");
const archives: string[] = [];
function unpack(name: "core" | "rxjs" | "transport") {
  const dest = join(modules, "@codemonument", "event-bus-" + name);
  mkdirSync(dest, { recursive: true });
  const filename = execFileSync(
    "npm",
    ["pack", "./packages/" + name, "--silent", "--ignore-scripts", "--pack-destination", consumer],
    { encoding: "utf8" },
  ).trim();
  const archive = join(consumer, filename);
  archives.push(archive);
  run("tar", "-xzf", archive, "-C", dest, "--strip-components=1");
  return dest;
}

function link(name: string, root = ".") {
  symlinkSync(resolve(root, "node_modules", name), join(modules, name), "dir");
}

const fixtures = ["consumer", "consumer-rxjs", "consumer-transport"];
function checkFixture(name: string, ...flags: string[]) {
  const source = join(consumer, name + ".mts");
  copyFileSync(join("scripts", name + ".mts"), source);
  compile(consumer, ...flags, source);
  const output = join(consumer, "out", name + ".mjs");
  run("node", output);
  return output;
}

function checkPeers(target: string, version: string) {
  project(target);
  const minimum = version === "7.8.1";
  run(
    "npm",
    "--prefix",
    target,
    "install",
    "--workspaces=false",
    "--strict-peer-deps",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    ...archives,
    "rxjs@" + version,
    ...(minimum ? ["typescript@5.4.2"] : []),
  );
  run("npm", "--prefix", target, "ls", "--all", "--workspaces=false");
  const sources = fixtures.map((name) => {
    const file = join(target, name + ".mts");
    copyFileSync(join(consumer, name + ".mts"), file);
    return file;
  });
  if (minimum) {
    // Keep workspace @types/node out of the TypeScript 5.4 consumer.
    run(
      join(target, "node_modules/.bin/tsc"),
      ...options,
      "--noEmit",
      "--typeRoots",
      join(target, "node_modules/@types"),
      ...sources,
    );
  }
  compile(target, ...sources);
  for (const name of fixtures) run("node", join(target, "out", name + ".mjs"));
}

let matrix: string | undefined;
try {
  project(consumer);
  // Exercise core before installing any optional dependencies.
  unpack("core");
  checkFixture("consumer", "--declaration");
  unpack("rxjs");
  link("rxjs");
  run("bun", checkFixture("consumer-rxjs"));

  const transport = unpack("transport");
  link("@standard-schema", "packages/transport");
  checkFixture("consumer-transport");
  run("node", join(transport, "examples/node-client.mjs"));
  for (const name of ["client", "worker", "service-worker"]) {
    const file = join(transport, "examples", name + ".mjs");
    assert.ok(statSync(file).size > 0, file);
  }

  link("zod");
  link("@types");
  run("bun", "scripts/check-skills.ts", consumer);
  const files = (pattern: string) => [
    ...new Glob(pattern).scanSync({ cwd: consumer, absolute: true }),
  ];
  compile(consumer, "--types", "node", ...files("skill-*.mts"));
  const examples = files("out/skill-event-bus-transport-*.mjs");
  assert.ok(examples.length, "Missing transport skill examples");
  for (const example of examples) run("node", example);

  mkdirSync("playground/.release", { recursive: true });
  matrix = mkdtempSync(resolve("playground/.release/npm."));
  for (const version of ["7.8.1", "7.8.2"]) checkPeers(join(matrix, version), version);
  run("node", "--expose-gc", "scripts/check-cancellation.ts");
} finally {
  rmSync(consumer, { recursive: true, force: true });
  if (matrix) rmSync(matrix, { recursive: true, force: true });
}
