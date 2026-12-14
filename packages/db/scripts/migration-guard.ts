// Guards that protect existing data when the schema changes.
//  1. Migrations are append-only: once a migration is locked, its file must never change.
//  2. Destructive statements (dropping or renaming tables/columns, changing types, deleting rows,
//     adding required columns without a default) are rejected unless the statement is marked
//     with a "-- destructive-ok: <reason>" comment, so every data-losing change is a deliberate,
//     reviewed decision.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface GuardIssue {
  file: string;
  message: string;
}

const DESTRUCTIVE: ReadonlyArray<{ pattern: RegExp; why: string }> = [
  { pattern: /\bdrop\s+table\b/i, why: "drops a table and all its rows" },
  { pattern: /\bdrop\s+column\b/i, why: "drops a column and its data" },
  { pattern: /\bdrop\s+schema\b/i, why: "drops a schema" },
  { pattern: /\bdrop\s+type\b/i, why: "drops a type that columns may use" },
  { pattern: /\btruncate\b/i, why: "deletes all rows" },
  { pattern: /\bdelete\s+from\b/i, why: "deletes rows" },
  {
    pattern: /\brename\s+(column\s+)?\S+\s+to\b|\brename\s+to\b/i,
    why: "renames a table or column, which breaks code still using the old name",
  },
  {
    pattern: /\balter\s+column\s+\S+\s+(set\s+data\s+)?type\b/i,
    why: "changes a column type, which can fail or lose precision on existing rows",
  },
  {
    pattern: /\balter\s+column\s+\S+\s+set\s+not\s+null\b/i,
    why: "makes a column required, which fails if existing rows are empty",
  },
  {
    pattern: /\badd\s+column\b(?![^;]*\bdefault\b)[^;]*\bnot\s+null\b/i,
    why: "adds a required column without a default, which breaks existing inserts",
  },
];

const ALLOW_MARKER = /--\s*destructive-ok:\s*\S+/i;

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Splits a migration into statements on drizzle's breakpoint marker (or blank-line-free semicolons). */
function statements(sqlText: string): string[] {
  return sqlText
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Removes "--" comments (except the allow marker check, done separately) and string literals. */
function stripCommentsAndStrings(stmt: string): string {
  return stmt
    .replace(/\$\$[\s\S]*?\$\$/g, "$$$$") // function bodies are checked by review, not regex
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/--[^\n]*/g, "");
}

export function findDestructive(file: string, sqlText: string): GuardIssue[] {
  const issues: GuardIssue[] = [];
  for (const stmt of statements(sqlText)) {
    if (ALLOW_MARKER.test(stmt)) continue;
    const code = stripCommentsAndStrings(stmt);
    for (const { pattern, why } of DESTRUCTIVE) {
      if (pattern.test(code)) {
        const preview = code.replace(/\s+/g, " ").trim().slice(0, 100);
        issues.push({
          file,
          message: `${why}: "${preview}". Use expand-and-contract (see packages/db/MIGRATIONS.md) or add "-- destructive-ok: <reason>" to the statement after review.`,
        });
      }
    }
  }
  return issues;
}

export type Lock = Record<string, string>;

export function checkLock(files: Record<string, string>, lock: Lock): GuardIssue[] {
  const issues: GuardIssue[] = [];
  for (const [file, hash] of Object.entries(lock)) {
    const text = files[file];
    if (text === undefined) {
      issues.push({ file, message: "a locked migration was deleted. Migrations are append-only." });
    } else if (sha256(text) !== hash) {
      issues.push({
        file,
        message:
          "a locked migration was edited. Databases that already ran it will not see the change. Write a new migration instead.",
      });
    }
  }
  for (const file of Object.keys(files)) {
    if (!(file in lock)) {
      issues.push({
        file,
        message: "new migration is not locked yet. Run `pnpm db:lock` after reviewing it.",
      });
    }
  }
  return issues;
}

export function readMigrations(dir: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => [f, readFileSync(join(dir, f), "utf8")]),
  );
}

// CLI: tsx scripts/migration-guard.ts [--lock]
if (process.argv[1]?.endsWith("migration-guard.ts")) {
  const dir = new URL("../migrations", import.meta.url).pathname;
  const lockPath = join(dir, "lock.json");
  const files = readMigrations(dir);
  const lock: Lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : {};

  const destructive = Object.entries(files).flatMap(([f, t]) => findDestructive(f, t));
  if (process.argv.includes("--lock")) {
    // Lock only adds new files. Changing an already locked file is never done by this command.
    const changed = checkLock(files, lock).filter((i) => !i.message.startsWith("new migration"));
    const problems = [...changed, ...destructive];
    if (problems.length) {
      for (const i of problems) console.error(`✗ ${i.file}: ${i.message}`);
      process.exit(1);
    }
    const next: Lock = { ...lock };
    for (const [f, t] of Object.entries(files)) if (!(f in next)) next[f] = sha256(t);
    writeFileSync(lockPath, JSON.stringify(next, null, 2) + "\n");
    console.log(`Locked ${Object.keys(next).length} migrations.`);
  } else {
    const problems = [...checkLock(files, lock), ...destructive];
    if (problems.length) {
      for (const i of problems) console.error(`✗ ${i.file}: ${i.message}`);
      process.exit(1);
    }
    console.log(
      `✓ ${Object.keys(files).length} migrations checked: append-only and non-destructive.`,
    );
  }
}
