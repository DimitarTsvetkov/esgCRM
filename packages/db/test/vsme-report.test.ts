// VSME Basic report (step 2.6): issuing rules for kind vsme_basic and the verify function.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const HASH = "b".repeat(64);
const TOTALS = {
  scope1Kg: "0.000",
  scope2LocationKg: "0.000",
  scope2MarketKg: "0.000",
  scope3Kg: "12.500",
  totalKg: "12.500",
};

describe.skipIf(!TEST_DATABASE_URL)("vsme report", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let org: string;
  let run: string;
  let n = 0;

  const code = () => `VSME-0000-${String((n += 1)).padStart(4, "0")}`.replace("VSME", "V5ME");
  const report = (version: number, over: object = {}, snap: object = {}) => ({
    organization_id: org,
    kind: "vsme_basic",
    run_id: null,
    period_from: "2025-01-01",
    period_to: "2025-12-31",
    locale: "bg",
    version,
    snapshot: {
      kind: "vsme_basic",
      issue: { version },
      company: { legalName: "V Report OOD", eik: "131468980" },
      period: { from: "2025-01-01", to: "2025-12-31" },
      datapoints: [],
      totals: null,
      ...snap,
    },
    snapshot_hash: HASH,
    verify_code: code(),
    issued_at: new Date().toISOString(),
    valid_until: "2027-12-13",
    ...over,
  });
  const issue = (r: object) =>
    asUser(sql, owner, async (tx) => {
      const [row] = await tx`SELECT public.issue_report(${JSON.stringify(r)}::jsonb) AS id`;
      return row!.id as string;
    });
  const verify = (c: string) =>
    asUser(sql, null, async (tx) => {
      const [row] = await tx`SELECT public.verify_report(${c}) AS v`;
      return row!.v as Record<string, unknown> | null;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    org = await asUser(sql, owner, async (tx) => {
      const [row] = await tx`SELECT public.create_organization('V Report OOD', 'sme') AS id`;
      return row!.id as string;
    });
    await sql`UPDATE public.organizations SET eik = '131468980' WHERE id = ${org}`;
    const [r] = await sql`
      INSERT INTO public.calculation_runs (organization_id, period_from, period_to, engine_version,
        factor_sets, scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg,
        line_count, unfactored_count)
      VALUES (${org}, '2025-01-01', '2025-12-31', 'calc-v1', '[]', 0, 0, 0, 12.5, 12.5, 1, 0)
      RETURNING id`;
    run = r!.id as string;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("issues a report without a calculation and shows it on the verify page", async () => {
    const r = report(1);
    await issue(r);
    const v = await verify(r.verify_code);
    expect(v).toMatchObject({ kind: "vsme_basic", status: "issued", legal_name: "V Report OOD" });
    expect(v!.totals).toBeNull();
    expect(v!.score).toBeNull();
  });

  it("checks the figures against the calculation they claim", async () => {
    await expect(issue(report(2, {}, { totals: TOTALS }))).rejects.toThrow(/run_required/);
    await expect(
      issue(report(2, { run_id: run }, { totals: { ...TOTALS, totalKg: "1.000" } })),
    ).rejects.toThrow(/snapshot_mismatch/);
    await expect(issue(report(2, { run_id: run }))).rejects.toThrow(/snapshot_mismatch/);
    const r = report(2, { run_id: run }, { totals: TOTALS });
    await issue(r);
    expect((await verify(r.verify_code))!.totals).toMatchObject({ totalKg: "12.500" });
  });

  it("refuses a snapshot of another kind, company or version", async () => {
    await expect(issue(report(3, {}, { kind: "esg_passport" }))).rejects.toThrow(
      /snapshot_mismatch/,
    );
    await expect(
      issue(report(3, {}, { company: { legalName: "Other OOD", eik: "131468980" } })),
    ).rejects.toThrow(/snapshot_mismatch/);
    await expect(issue(report(3, {}, { issue: { version: 9 } }))).rejects.toThrow(
      /version_conflict/,
    );
    await expect(issue(report(3, { kind: "data_export" }))).rejects.toThrow(/kind_not_supported/);
  });

  it("needs the Growth plan or a trial", async () => {
    await sql`UPDATE public.subscriptions SET plan = 'starter', interval = 'year', status = 'active'
      WHERE organization_id = ${org}`;
    await expect(issue(report(3))).rejects.toThrow(/plan_required/);
    await sql`UPDATE public.subscriptions SET plan = 'growth', interval = 'month' WHERE organization_id = ${org}`;
    await issue(report(3));
  });

  it("shows a passport's score band only when the score is not preliminary", async () => {
    const passport = (version: number, score: object) => ({
      ...report(
        version,
        { kind: "esg_passport", run_id: run },
        { kind: "esg_passport", totals: TOTALS, score },
      ),
    });
    const shown = passport(1, { band: "C", total: 61, preliminary: false });
    await issue(shown);
    expect((await verify(shown.verify_code))!.score).toEqual({ band: "C", total: 61 });
    const hidden = passport(2, { band: "A", total: 100, preliminary: true });
    await issue(hidden);
    expect((await verify(hidden.verify_code))!.score).toBeNull();
  });
});
