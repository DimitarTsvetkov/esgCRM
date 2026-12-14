// Calculation runs (step 1.4): saving a run with its lines, immutability and isolation.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("calculation runs", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const run = (org: string) => ({
    organization_id: org,
    period_from: "2026-01-01",
    period_to: "2026-12-31",
    engine_version: "calc-v1",
    factor_sets: [{ id: "exiobase-3.8.2-2019-v1", version: 1 }],
    scope1_kg: "0",
    scope2_location_kg: "0",
    scope2_market_kg: "0",
    scope3_kg: "12.5",
    total_kg: "12.5",
    line_count: 1,
    unfactored_count: 1,
  });
  const lines = [
    {
      source_type: "transaction",
      source_id: "00000000-0000-4000-8000-000000000001",
      category_code: "services.it_cloud",
      scope: 3,
      s3_category: 1,
      method: "spend",
      quality_tier: 4,
      spend_eur: "120",
      spend_eur_factor_basis: "90.5",
      factor_id: "exiobase-3.8.2-2019-v1:exiobase:p72:BG",
      factor_set_id: "exiobase-3.8.2-2019-v1",
      factor_set_version: 1,
      match_step: "country",
      kg_co2e: "12.5",
      booked_month: "2026-03-01",
    },
    {
      source_type: "transaction",
      source_id: "00000000-0000-4000-8000-000000000002",
      category_code: "fuel.diesel",
      scope: 1,
      spend_eur: "80",
      unfactored_reason: "needs_quantity",
      booked_month: "2026-03-01",
    },
  ];
  const save = (userId: string, r: object, l: object[]) =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.save_calculation_run(${JSON.stringify(r)}::jsonb, ${JSON.stringify(l)}::jsonb) AS id`;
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
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("saves a run with its lines in one call", async () => {
    const id = await save(owner, run(orgA), lines);
    const rows = await asUser(
      sql,
      viewer,
      (tx) =>
        tx`SELECT category_code, kg_co2e, unfactored_reason FROM public.emission_lines WHERE run_id = ${id} ORDER BY category_code`,
    );
    expect(rows.map((r) => [r.category_code, r.kg_co2e, r.unfactored_reason])).toEqual([
      ["fuel.diesel", null, "needs_quantity"],
      ["services.it_cloud", "12.500000", null],
    ]);
    const [r] = await sql`SELECT triggered_by FROM public.calculation_runs WHERE id = ${id}`;
    expect(r!.triggered_by).toBe(owner);
  });

  it("rejects totals that are not the sum of the lines (step 1.9 review)", async () => {
    await expect(
      save(owner, { ...run(orgA), scope3_kg: "1", total_kg: "1" }, lines),
    ).rejects.toThrow(/run_totals_mismatch/);
    await expect(save(owner, { ...run(orgA), total_kg: "99" }, lines)).rejects.toThrow(
      /run_totals_mismatch/,
    );
    await expect(save(owner, { ...run(orgA), line_count: 5 }, lines)).rejects.toThrow(
      /run_totals_mismatch/,
    );
    // Market-based Scope 2 is never part of the total.
    const s2 = [
      { ...lines[0], scope: 2, scope2_method: "location", s3_category: null, kg_co2e: "3" },
      {
        ...lines[0],
        scope: 2,
        scope2_method: "market",
        s3_category: null,
        kg_co2e: "4",
        source_id: "00000000-0000-4000-8000-000000000003",
      },
    ];
    await save(
      owner,
      {
        ...run(orgA),
        scope2_location_kg: "3",
        scope2_market_kg: "4",
        scope3_kg: "0",
        total_kg: "3",
        line_count: 2,
        unfactored_count: 0,
      },
      s2,
    );
  });

  it("rejects a line that has both a result and a reason, or neither", async () => {
    await expect(
      save(owner, { ...run(orgA), unfactored_count: 0 }, [{ ...lines[0], unfactored_reason: "x" }]),
    ).rejects.toThrow(/emission_lines_factored/);
    await expect(
      save(owner, run(orgA), [{ ...lines[1], unfactored_reason: undefined }]),
    ).rejects.toThrow(/emission_lines_factored|run_totals_mismatch/);
  });

  it("does not let a viewer or another company save a run", async () => {
    await expect(save(viewer, run(orgA), lines)).rejects.toThrow(RLS_ERROR);
    await expect(save(stranger, run(orgA), lines)).rejects.toThrow(RLS_ERROR);
    // ...but each company saves its own.
    await expect(save(stranger, run(orgB), lines)).resolves.toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps runs unchangeable and private", async () => {
    const id = await save(owner, run(orgA), lines);
    // No UPDATE or DELETE policy: the statements change nothing (or are refused outright).
    await asUser(
      sql,
      owner,
      (tx) => tx`UPDATE public.calculation_runs SET total_kg = 0 WHERE id = ${id}`,
    ).catch(() => undefined);
    await asUser(
      sql,
      owner,
      (tx) => tx`DELETE FROM public.emission_lines WHERE run_id = ${id}`,
    ).catch(() => undefined);
    const [after] = await sql`SELECT total_kg FROM public.calculation_runs WHERE id = ${id}`;
    expect(after!.total_kg).toBe("12.500000");
    const [count] =
      await sql`SELECT count(*)::int AS n FROM public.emission_lines WHERE run_id = ${id}`;
    expect(count!.n).toBe(2);
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.calculation_runs WHERE organization_id = ${orgA}`,
    );
    expect(seen).toHaveLength(0);
  });
});
