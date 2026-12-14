// pnpm launch:check [--env-file path]
// Checks the production settings before going live. Without --env-file it checks the current
// environment (for example in the hosting provider's build). Values are never printed.
import { readFileSync } from "node:fs";
import { launchChecks, parseDotenv } from "../src/lib/launch-check";

const i = process.argv.indexOf("--env-file");
const env =
  i > 0 && process.argv[i + 1]
    ? { ...parseDotenv(readFileSync(process.argv[i + 1]!, "utf8")) }
    : (process.env as Record<string, string | undefined>);

const results = launchChecks(env);
for (const r of results) {
  const mark = r.ok ? "✓" : r.level === "error" ? "✗" : "!";
  console.log(`${mark} ${r.message}`);
}
const errors = results.filter((r) => !r.ok && r.level === "error").length;
const warnings = results.filter((r) => !r.ok && r.level === "warning").length;
console.log(`\n${errors} to fix, ${warnings} to check by hand.`);
process.exit(errors ? 1 : 0);
