# Testing

Use Node.js, Bun and browsers as the test runtimes for this repository.
Follow the commands in the README for local checks and release verification.

Do not run or recommend Deno tests, type checks or release smoke tests.
Exclude Deno from coverage expectations during test audits.

Keep JSR packaging, publishing and registry verification in scope. Use the
existing Bun and Node.js tooling for these tasks.

# Scripts

Write all scripts and benchmarks in TypeScript (`.ts`). Only example files
may use JavaScript (`.js` or `.mjs`).

# npm release verification

After a successful npm publish, wait at least 60 seconds before checking the
npm registry for the new version. If the registry returns HTTP 404, retry
the check at intervals to allow time for the release to propagate.
