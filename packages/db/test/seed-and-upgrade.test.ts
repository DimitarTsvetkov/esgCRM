// Mock data loads cleanly, is safe to load twice, and survives every schema upgrade.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accessGrants, memberships, organizations, users } from "../seed/data";
import { seed } from "../seed/seed";
import { asUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const MIGRATIONS = fileURLToPath(new URL("../migrations", import.meta.url));
const ORG = Object.fromEntries(organizations.map((o) => [o.legalName.split(" ")[0], o.id]));
const USER = Object.fromEntries(users.map((u) => [u.email.split(".")[0], u.id]));

/** All rows of every public table, keyed by table, so data can be compared before and after. */
async function snapshot(sql: postgres.Sql) {
  const tables = await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`;
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const { table_name } of tables) {
    out[table_name] = await sql.unsafe(`SELECT * FROM public."${table_name}" ORDER BY 1`);
  }
  return out;
}

/** A copy of the migrations folder that only contains the first `count` migrations. */
function firstMigrations(count: number): string {
  const dir = mkdtempSync(join(tmpdir(), "esg-migrations-"));
  cpSync(MIGRATIONS, dir, { recursive: true });
  const journalPath = join(dir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.slice(0, count);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

describe.skipIf(!TEST_DATABASE_URL)("mock data", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    await seed(sql);
  });
  afterAll(async () => teardown?.());

  it("loads every mock row", async () => {
    const counts = await sql`
      SELECT (SELECT count(*) FROM organizations)::int AS orgs,
             (SELECT count(*) FROM memberships)::int AS members,
             (SELECT count(*) FROM access_grants)::int AS grants,
             (SELECT count(*) FROM profiles)::int AS profiles`;
    expect(counts[0]).toEqual({
      orgs: organizations.length,
      members: memberships.length,
      grants: accessGrants.length,
      profiles: users.length,
    });
  });

  it("can be loaded again without duplicates or changes", async () => {
    const before = await snapshot(sql);
    await seed(sql);
    const after = await snapshot(sql);
    // updated_at may move on re-seed; everything else must be identical.
    const strip = (s: typeof before) =>
      JSON.parse(JSON.stringify(s, (k, v) => (k === "updated_at" ? undefined : v)));
    expect(strip(after)).toEqual(strip(before));
  });

  it("gives the accounting firm its active clients only", async () => {
    const rows = await asUser(sql, USER.nikolay!, (tx) => tx`SELECT id FROM organizations`);
    expect(rows.map((r) => r.id).sort()).toEqual(
      [ORG["Счетоводна"], ORG["Бързи"], ORG["Пекарна"]].sort(),
    );
  });

  it("gives the bank the borrower that shared reports with it", async () => {
    const rows = await asUser(sql, USER.elena!, (tx) => tx`SELECT id FROM organizations`);
    expect(rows.map((r) => r.id).sort()).toEqual([ORG["Демо"], ORG["Бързи"]].sort());
  });

  it("ignores the expired grant to the buyer", async () => {
    const rows = await asUser(sql, USER.georgi!, (tx) => tx`SELECT id FROM organizations`);
    // Georgi is admin at the IT firm and viewer at the buyer; the IT → buyer grant has expired.
    expect(rows.map((r) => r.id).sort()).toEqual([ORG["Код"], ORG["Пример"]].sort());
  });
});

// Tables a migration may add rows to (reference data; billing rows created for existing
// organisations, so nobody loses access when billing arrives). Rows may be added, none may change.
const REFERENCE_TABLES = new Set([
  "esg_categories",
  "subscriptions",
  "invoice_series",
  "section_assignments",
  "audit_log",
  // Created for every partner, bank and buyer workspace by a trigger (0024).
  "crm_pipelines",
  "crm_stages",
]);

describe.skipIf(!TEST_DATABASE_URL)("schema upgrades keep existing data", () => {
  it("every migration leaves rows written before it unchanged", async () => {
    const journal = JSON.parse(readFileSync(join(MIGRATIONS, "meta", "_journal.json"), "utf8"));
    const total: number = journal.entries.length;

    // For each upgrade step: build the database as it was before the step, write mock data,
    // apply the step, and check that every earlier row and value is still there.
    for (let step = 1; step < total; step++) {
      const { sql, teardown } = await setupDatabase({ migrate: false });
      try {
        await migrate(drizzle(sql), { migrationsFolder: firstMigrations(step) });
        await seed(sql);
        const before = await snapshot(sql);

        await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
        const after = await snapshot(sql);

        for (const [table, rows] of Object.entries(before)) {
          expect(
            after[table],
            `table ${table} must still exist after migration ${step}`,
          ).toBeDefined();
          if (REFERENCE_TABLES.has(table)) {
            // Reference data (e.g. the category taxonomy) may gain rows; none may change or go.
            for (const row of rows) {
              expect(after[table], `${table} after migration ${step}`).toContainEqual(
                expect.objectContaining(row),
              );
            }
            continue;
          }
          expect(after[table]!.length, `rows kept in ${table}`).toBe(rows.length);
          rows.forEach((row, i) => {
            // New columns are fine; every old column must keep its value.
            expect(after[table]![i], `${table} row ${i} after migration ${step}`).toMatchObject(
              row,
            );
          });
        }
      } finally {
        await teardown();
      }
    }
  }, 120_000);
});
