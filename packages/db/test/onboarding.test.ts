// Sites, vehicles and the company profile (step 1.1): tenant isolation and role rules.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("onboarding data: sites, vehicles, profile", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let siteA: string;
  let siteB: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${viewer}, 'viewer')`;
    siteA = await asUser(sql, owner, async (tx) => {
      const [r] =
        await tx`INSERT INTO public.sites (organization_id, name, type, heating) VALUES (${orgA}, 'Depot Sofia', 'warehouse', 'natural_gas') RETURNING id`;
      return r!.id as string;
    });
    siteB = await asUser(sql, stranger, async (tx) => {
      const [r] =
        await tx`INSERT INTO public.sites (organization_id, name) VALUES (${orgB}, 'Shop') RETURNING id`;
      return r!.id as string;
    });
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("owners save the company profile", async () => {
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`UPDATE public.organizations SET eik = '203445228', nace_code = '49.41', reporting_year = 2025, headcount = 18, onboarding_step = 2 WHERE id = ${orgA}`,
    );
    const [row] =
      await sql`SELECT eik, headcount, currency FROM public.organizations WHERE id = ${orgA}`;
    expect(row).toEqual({ eik: "203445228", headcount: 18, currency: "EUR" });
  });

  it("rejects impossible values", async () => {
    await expect(
      sql`UPDATE public.organizations SET headcount = -1 WHERE id = ${orgA}`,
    ).rejects.toThrow(/organizations_headcount_valid/);
    await expect(
      sql`UPDATE public.organizations SET onboarding_step = 9 WHERE id = ${orgA}`,
    ).rejects.toThrow(/organizations_onboarding_step/);
  });

  it("members see their own sites only", async () => {
    const rows = await asUser(sql, viewer, (tx) => tx`SELECT id FROM public.sites`);
    expect(rows.map((r) => r.id)).toEqual([siteA]);
    const none = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.sites WHERE organization_id = ${orgA}`,
    );
    expect(none).toHaveLength(0);
    expect(await asUser(sql, null, (tx) => tx`SELECT id FROM public.sites`)).toHaveLength(0);
  });

  it("viewers cannot add, change or remove sites", async () => {
    await expect(
      asUser(
        sql,
        viewer,
        (tx) => tx`INSERT INTO public.sites (organization_id, name) VALUES (${orgA}, 'X')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
    const upd = await asUser(
      sql,
      viewer,
      (tx) => tx`UPDATE public.sites SET name = 'Y' WHERE id = ${siteA}`,
    );
    expect(upd.count).toBe(0);
    const del = await asUser(sql, viewer, (tx) => tx`DELETE FROM public.sites WHERE id = ${siteA}`);
    expect(del.count).toBe(0);
  });

  it("nobody can write into another company", async () => {
    await expect(
      asUser(
        sql,
        owner,
        (tx) => tx`INSERT INTO public.sites (organization_id, name) VALUES (${orgB}, 'X')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
  });

  it("vehicles can only point at a site of the same company", async () => {
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`INSERT INTO public.vehicles (organization_id, site_id, kind, fuel, count) VALUES (${orgA}, ${siteA}, 'truck', 'diesel', 14)`,
    );
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`INSERT INTO public.vehicles (organization_id, site_id, kind, fuel) VALUES (${orgA}, ${siteB}, 'van', 'petrol')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
    const seen = await asUser(sql, stranger, (tx) => tx`SELECT id FROM public.vehicles`);
    expect(seen).toHaveLength(0);
  });

  it("a vehicle count must be positive", async () => {
    await expect(
      sql`INSERT INTO public.vehicles (organization_id, kind, fuel, count) VALUES (${orgA}, 'car', 'ev', 0)`,
    ).rejects.toThrow(/vehicles_count_positive/);
  });
});
