import { describe, expect, it } from "vitest";
import { checkLock, findDestructive, readMigrations, sha256 } from "../scripts/migration-guard";

const issues = (sqlText: string) => findDestructive("x.sql", sqlText).map((i) => i.message);

describe("destructive migration check", () => {
  it.each([
    ["DROP TABLE organizations;"],
    ['ALTER TABLE "organizations" DROP COLUMN "eik";'],
    ['ALTER TABLE "organizations" RENAME COLUMN "eik" TO "uic";'],
    ['ALTER TABLE "organizations" RENAME TO "companies";'],
    ['ALTER TABLE "organizations" ALTER COLUMN "revenue_eur" SET DATA TYPE integer;'],
    ['ALTER TABLE "organizations" ALTER COLUMN "eik" TYPE varchar(9);'],
    ['ALTER TABLE "organizations" ALTER COLUMN "eik" SET NOT NULL;'],
    ['ALTER TABLE "organizations" ADD COLUMN "city" text NOT NULL;'],
    ["TRUNCATE memberships;"],
    ["DELETE FROM memberships WHERE role = 'viewer';"],
    ['DROP TYPE "public"."locale";'],
  ])("rejects %s", (statement) => {
    expect(issues(statement)).toHaveLength(1);
  });

  it.each([
    ['ALTER TABLE "organizations" ADD COLUMN "city" text;'],
    ['ALTER TABLE "organizations" ADD COLUMN "active" boolean DEFAULT true NOT NULL;'],
    ['CREATE INDEX "x" ON "organizations" ("eik");'],
    ["DROP POLICY IF EXISTS p ON organizations;"],
    ["CREATE POLICY p ON t FOR DELETE TO authenticated USING (true);"],
    ["CREATE TRIGGER t AFTER UPDATE OR DELETE ON memberships FOR EACH ROW EXECUTE FUNCTION f();"],
    ["SELECT 'drop table x';"],
  ])("allows %s", (statement) => {
    expect(issues(statement)).toEqual([]);
  });

  it("allows a destructive statement that carries a reviewed reason", () => {
    expect(
      issues(
        "-- destructive-ok: column unused since 0007, data copied to city_id\nALTER TABLE t DROP COLUMN city;",
      ),
    ).toEqual([]);
  });

  it("checks each statement separately", () => {
    const text =
      "-- destructive-ok: reviewed\nDROP TABLE a;\n--> statement-breakpoint\nDROP TABLE b;";
    expect(issues(text)).toHaveLength(1);
  });
});

describe("append-only migration lock", () => {
  const files = { "0000_a.sql": "CREATE TABLE a ();", "0001_b.sql": "CREATE TABLE b ();" };
  const lock = {
    "0000_a.sql": sha256(files["0000_a.sql"]),
    "0001_b.sql": sha256(files["0001_b.sql"]),
  };

  it("passes when nothing changed", () => {
    expect(checkLock(files, lock)).toEqual([]);
  });
  it("fails when a locked migration is edited", () => {
    expect(
      checkLock({ ...files, "0000_a.sql": "CREATE TABLE a (id int);" }, lock)[0]?.message,
    ).toMatch(/edited/);
  });
  it("fails when a locked migration is deleted", () => {
    expect(checkLock({ "0001_b.sql": files["0001_b.sql"] }, lock)[0]?.message).toMatch(/deleted/);
  });
  it("asks for new migrations to be locked", () => {
    expect(checkLock({ ...files, "0002_c.sql": "x" }, lock)[0]?.message).toMatch(/not locked/);
  });
});

describe("the real migrations", () => {
  it("are all locked, unchanged and non-destructive", async () => {
    const { readFileSync } = await import("node:fs");
    const dir = new URL("../migrations", import.meta.url).pathname;
    const real = readMigrations(dir);
    const realLock = JSON.parse(readFileSync(`${dir}/lock.json`, "utf8"));
    expect(checkLock(real, realLock)).toEqual([]);
    expect(Object.entries(real).flatMap(([f, t]) => findDestructive(f, t))).toEqual([]);
  });
});
