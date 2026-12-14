// Targets and action plan (step 2.7).
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("action plan", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let contributor: string;
  let viewer: string;
  let stranger: string;
  let org: string;
  let otherOrg: string;
  let run: string;
  let otherRun: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const addRun = async (o: string, year: number, s1: number, s2: number, s3: number) => {
    const [r] = await sql`
      INSERT INTO public.calculation_runs (organization_id, period_from, period_to, engine_version,
        factor_sets, scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg,
        line_count, unfactored_count)
      VALUES (${o}, ${`${year}-01-01`}, ${`${year}-12-31`}, 'calc-v1', '[]', ${s1}, ${s2}, 0,
        ${s3}, ${s1 + s2 + s3}, 1, 0)
      RETURNING id`;
    return r!.id as string;
  };
  const target = (userId: string, values: Record<string, unknown>) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`INSERT INTO public.reduction_targets ${tx({
        organization_id: org,
        scope: "s12",
        base_year: 2025,
        base_run_id: run,
        base_kg: "1",
        target_year: 2030,
        reduction_pct: "21",
        created_by: userId,
        ...values,
      })} RETURNING *`;
      return row!;
    });
  const action = (userId: string, values: Record<string, unknown> = {}) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`INSERT INTO public.plan_actions ${tx({
        organization_id: org,
        title: "  LED осветление  ",
        library_key: "led_retrofit",
        created_by: userId,
        updated_by: userId,
        ...values,
      })} RETURNING *`;
      return row!;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    contributor = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    org = await createOrg(owner, "План ЕООД");
    otherOrg = await createOrg(stranger, "Друг ЕООД");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${org}, ${contributor}, 'contributor'), (${org}, ${viewer}, 'viewer')`;
    run = await addRun(org, 2025, 1000, 500, 4000);
    otherRun = await addRun(otherOrg, 2025, 10, 10, 10);
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("copies the base from the calculation, whatever the caller sends", async () => {
    const t12 = await target(owner, {});
    expect(t12.base_kg).toBe("1500.000");
    const t123 = await target(owner, { scope: "s123", reduction_pct: "42" });
    expect(t123.base_kg).toBe("5500.000");
  });

  it("allows one active target per scope, kept as history when archived", async () => {
    await expect(target(owner, {})).rejects.toThrow(/reduction_targets_active_key/);
    const [active] = await sql`SELECT id FROM public.reduction_targets
      WHERE organization_id = ${org} AND scope = 's12' AND archived_at IS NULL`;
    await expect(
      asUser(sql, contributor, (tx) => tx`SELECT public.archive_reduction_target(${active!.id})`),
    ).rejects.toThrow(/not_allowed/);
    await asUser(sql, owner, (tx) => tx`SELECT public.archive_reduction_target(${active!.id})`);
    await target(owner, { reduction_pct: "30" });
    const rows = await sql`SELECT archived_at FROM public.reduction_targets
      WHERE organization_id = ${org} AND scope = 's12'`;
    expect(rows.length).toBe(2);
  });

  it("refuses other companies' runs, wrong years, bad numbers and non-admins", async () => {
    await expect(target(owner, { base_run_id: otherRun })).rejects.toThrow(/base_run_required/);
    await expect(target(owner, { scope: "s123", base_year: 2024 })).rejects.toThrow(
      /base_year_mismatch/,
    );
    await expect(target(owner, { scope: "s123", target_year: 2025 })).rejects.toThrow(
      /reduction_targets_years/,
    );
    await expect(target(owner, { scope: "s123", reduction_pct: "120" })).rejects.toThrow(
      /reduction_targets_pct/,
    );
    await expect(target(contributor, { scope: "s123" })).rejects.toThrow(RLS_ERROR);
    const seen = await asUser(sql, viewer, (tx) => tx`SELECT id FROM public.reduction_targets`);
    expect(seen.length).toBeGreaterThan(0);
    const strangers = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.reduction_targets WHERE organization_id = ${org}`,
    );
    expect(strangers.length).toBe(0);
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`UPDATE public.reduction_targets SET reduction_pct = 90 WHERE organization_id = ${org}`,
      ),
    ).resolves.toHaveLength(0);
  });

  it("lets contributors with the section manage actions and records completion", async () => {
    await expect(action(contributor)).rejects.toThrow(RLS_ERROR);
    await sql`INSERT INTO public.section_assignments (organization_id, membership_id, section)
      SELECT organization_id, id, 'action_plan' FROM public.memberships
      WHERE organization_id = ${org} AND user_id = ${contributor}`;
    const a = await action(contributor, { owner_user_id: viewer, completed_at: "2020-01-01" });
    expect(a.title).toBe("LED осветление");
    expect(a.completed_at).toBeNull();
    const [done] = await asUser(
      sql,
      contributor,
      (tx) =>
        tx`UPDATE public.plan_actions SET status = 'done', updated_by = ${contributor}
         WHERE id = ${a.id} RETURNING completed_at`,
    );
    expect(done!.completed_at).not.toBeNull();
    const [back] = await asUser(
      sql,
      owner,
      (tx) =>
        tx`UPDATE public.plan_actions SET status = 'in_progress', updated_by = ${owner}
         WHERE id = ${a.id} RETURNING completed_at`,
    );
    expect(back!.completed_at).toBeNull();
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`UPDATE public.plan_actions SET library_key = 'solar_pv', updated_by = ${owner} WHERE id = ${a.id}`,
      ),
    ).rejects.toThrow(/action_immutable_fields/);
    // Only owners and admins delete.
    expect(
      await asUser(
        sql,
        contributor,
        (tx) => tx`DELETE FROM public.plan_actions WHERE id = ${a.id} RETURNING id`,
      ),
    ).toHaveLength(0);
    expect(
      await asUser(
        sql,
        owner,
        (tx) => tx`DELETE FROM public.plan_actions WHERE id = ${a.id} RETURNING id`,
      ),
    ).toHaveLength(1);
  });

  it("keeps action owners inside the company and viewers read-only", async () => {
    await expect(action(owner, { owner_user_id: stranger })).rejects.toThrow(/owner_not_member/);
    await expect(action(viewer)).rejects.toThrow(RLS_ERROR);
    await expect(action(stranger)).rejects.toThrow(RLS_ERROR);
    await action(owner, { title: "Еко шофиране", library_key: null });
    const seen = await asUser(sql, viewer, (tx) => tx`SELECT title FROM public.plan_actions`);
    expect(seen.map((r) => r.title)).toContain("Еко шофиране");
  });
});
