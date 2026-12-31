import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { YAML } from "bun";

const cwd = process.argv[2];
const intent = (...args: string[]) => execFileSync("intent", args, { cwd, encoding: "utf8" });
const { skills }: { skills: { use: string; packageVersion: string }[] } = JSON.parse(
  intent("list", "--json"),
);

for (const name of ["event-bus-core", "event-bus-rxjs", "event-bus-transport"]) {
  const library = `@codemonument/${name}`;
  const use = `${library}#${name}`;
  const pkg = join(cwd, "node_modules", library);
  const { version } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  assert.equal(skills.find((skill) => skill.use === use)?.packageVersion, version, use);

  const markdown = intent("load", use);
  const packed = readFileSync(join(pkg, "skills", name, "SKILL.md"), "utf8");
  const base = `node_modules/${library}/skills/${name}/`;
  assert.equal(markdown.trim(), packed.trim().replaceAll("](references/", `](${base}references/`));
  const references = [...packed.matchAll(/\]\((references\/[\w-]+\.md)\)/g)].map(([, path]) =>
    readFileSync(join(cwd, base, path), "utf8"),
  );
  const readme = readFileSync(join(pkg, "README.md"), "utf8");
  const major = Math.max(3, Number(version.split(".")[0]));
  for (const [, dependency, range] of (readme + "\n" + markdown).matchAll(
    /@codemonument\/event-bus-(core|rxjs|transport)@\^(\d+)/g,
  )) {
    assert.equal(Number(range), major, `Stale ${dependency} install guidance in ${name}`);
  }
  const frontmatter = YAML.parse(markdown.split("---\n")[1]) as {
    name: string;
    metadata: { library: string; library_version: string };
  };
  assert.equal(frontmatter.name, name);
  assert.equal(frontmatter.metadata.library, library);
  assert.equal(frontmatter.metadata.library_version, version);

  // Compile each example independently so snippets cannot share imports or bindings.
  const examples = [
    ...[markdown, ...references].join("\n").matchAll(/^```(?:ts|typescript)\n([\s\S]*?)^```$/gm),
  ];
  assert.ok(examples.length, `Missing TypeScript examples in ${use}`);
  for (const [index, match] of examples.entries()) {
    writeFileSync(join(cwd, `skill-${name}-${index}.mts`), match[1]);
  }
  console.log(`Loaded ${use} (${version}), checking ${examples.length} examples`);
}
