// Append-only fingerprint lock for published factor sets (same idea as the migration lock).
//   pnpm factors:check  fails if a published set changed or a locked set disappeared
//   pnpm factors:lock   adds fingerprints for newly published sets; never rewrites existing ones
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { canonicalJson, FACTOR_SETS } from "../src/registry";

export const LOCK_PATH = fileURLToPath(new URL("../sets.lock.json", import.meta.url));

export type Lock = Record<string, string>;

export function fingerprint(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function readLock(path = LOCK_PATH): Lock {
  return JSON.parse(readFileSync(path, "utf8")) as Lock;
}

export function checkLock(lock: Lock, sets = FACTOR_SETS): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const set of sets) {
    if (ids.has(set.meta.id)) issues.push(`Duplicate factor set id: ${set.meta.id}`);
    ids.add(set.meta.id);
    if (set.meta.status === "draft") continue;
    const locked = lock[set.meta.id];
    if (!locked) issues.push(`${set.meta.id} is published but not locked. Run pnpm factors:lock.`);
    else if (locked !== fingerprint(set))
      issues.push(
        `${set.meta.id} changed after it was published. Published sets are immutable: add a new version instead.`,
      );
  }
  for (const id of Object.keys(lock)) {
    if (!ids.has(id))
      issues.push(`${id} is locked but no longer exists. Sets are never deleted: mark it retired.`);
  }
  return issues;
}

function main(): void {
  const lock = readLock();
  if (process.argv.includes("--lock")) {
    for (const set of FACTOR_SETS) {
      if (set.meta.status !== "draft" && !lock[set.meta.id]) lock[set.meta.id] = fingerprint(set);
    }
    writeFileSync(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`);
  }
  const issues = checkLock(lock);
  if (issues.length > 0) {
    for (const i of issues) console.error(`✗ ${i}`);
    process.exit(1);
  }
  console.log(`✓ ${FACTOR_SETS.length} factor sets match sets.lock.json`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
