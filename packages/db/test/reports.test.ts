// Reports (step 1.7): issuing, versions, immutability, withdrawal and the public verify function.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const HASH = "a".repeat(64);

describe.skipIf(!TEST_DATABASE_URL)("reports", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let contributor: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let runA: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const report = (org: string, version: number, code: string, over: object = {}) => ({
    organization_id: org,
    kind: "esg_passport",
    run_id: runA,
    period_from: "2025-01-01",
    period_to: "2025-12-31",
    locale: "bg",
    version,
    snapshot: {
      kind: "esg_passport",
      issue: { version },
      company: { legalName: "A Logistics OOD", eik: "131468980" },
      period: { from: "2025-01-01", to: "2025-12-31" },
      totals: {
        scope1Kg: "0.000",
        scope2LocationKg: "0.000",
        scope2MarketKg: "0.000",
        scope3Kg: "12.500",
        totalKg: "12.500",
      },
    },
    snapshot_hash: HASH,
    verify_code: code,
    issued_at: new Date().toISOString(),
    valid_until: "2027-12-13",
    ...over,
  });
  const issue = (userId: string, r: object) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.issue_report(${JSON.stringify(r)}::jsonb) AS id`;
      return row!.id as string;
    });
  const verify = (code: string) =>
    asUser(sql, null, async (tx) => {
      const [row] = await tx`SELECT public.verify_report(${code}, ${"ip-hash"}) AS v`;
      return row!.v as Record<string, unknown> | null;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    contributor = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${contributor}, 'contributor')`;
    await sql`UPDATE public.organizations SET eik = '131468980' WHERE id = ${orgA}`;
    const [run] = await sql`
      INSERT INTO public.calculation_runs (organization_id, period_from, period_to, engine_version,
        factor_sets, scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg,
        line_count, unfactored_count)
      VALUES (${orgA}, '2025-01-01', '2025-12-31', 'calc-v1', '[]', 0, 0, 0, 12.5, 12.5, 1, 0)
      RETURNING id`;
    runA = run!.id as string;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("refuses a passport whose figures or company differ from its calculation (step 1.9 review)", async () => {
    const forged = (snap: object, over: object = {}) =>
      report(orgA, 1, "ZZZZ-ZZZZ-ZZZ1", {
        snapshot: { ...report(orgA, 1, "x").snapshot, ...snap },
        ...over,
      });
    await expect(
      issue(
        owner,
        forged({
          totals: { ...report(orgA, 1, "x").snapshot.totals, totalKg: "1.000", scope3Kg: "1.000" },
        }),
      ),
    ).rejects.toThrow(/snapshot_mismatch/);
    await expect(
      issue(owner, forged({ company: { legalName: "Someone Else OOD", eik: "131468980" } })),
    ).rejects.toThrow(/snapshot_mismatch/);
    await expect(
      issue(owner, forged({ period: { from: "2024-01-01", to: "2024-12-31" } })),
    ).rejects.toThrow(/snapshot_mismatch/);
    await expect(issue(owner, forged({}, { run_id: null }))).rejects.toThrow(/run_required/);
  });

  it("lets an owner issue, numbers versions and supersedes the older one", async () => {
    const first = await issue(owner, report(orgA, 1, "AAAA-BBBB-CCC1"));
    await expect(issue(owner, report(orgA, 1, "AAAA-BBBB-CCC2"))).rejects.toThrow(
      /version_conflict/,
    );
    const second = await issue(owner, report(orgA, 2, "AAAA-BBBB-CCC2"));
    const rows =
      await sql`SELECT id, status, superseded_by, issued_by FROM public.reports WHERE organization_id = ${orgA} ORDER BY version`;
    expect(rows.map((r) => r.status)).toEqual(["superseded", "issued"]);
    expect(rows[0]!.superseded_by).toBe(second);
    expect(rows[1]!.issued_by).toBe(owner);
    expect(first).not.toBe(second);
  });

  it("refuses contributors, strangers and other companies' runs", async () => {
    await expect(issue(contributor, report(orgA, 3, "AAAA-BBBB-CCC3"))).rejects.toThrow(
      /not_allowed/,
    );
    await expect(issue(stranger, report(orgA, 3, "AAAA-BBBB-CCC3"))).rejects.toThrow(/not_allowed/);
    await expect(issue(stranger, report(orgB, 1, "AAAA-BBBB-CCC3"))).rejects.toThrow(
      /run_not_found/,
    );
  });

  it("does not allow direct writes or edits of issued content", async () => {
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`INSERT INTO public.reports (organization_id, kind, period_from, period_to, locale, version, status, snapshot, snapshot_hash, verify_code, issued_at, valid_until)
           VALUES (${orgA}, 'esg_passport', '2024-01-01', '2024-12-31', 'bg', 1, 'issued', '{}', ${HASH}, 'AAAA-BBBB-CCC9', now(), '2027-01-01')`,
      ),
    ).rejects.toThrow(/row-level security/);
    // Even the database owner cannot change the snapshot of an issued report.
    await expect(
      sql`UPDATE public.reports SET snapshot = '{}' WHERE verify_code = 'AAAA-BBBB-CCC2'`,
    ).rejects.toThrow(/report_immutable/);
    await expect(
      sql`UPDATE public.reports SET status = 'issued' WHERE verify_code = 'AAAA-BBBB-CCC1'`,
    ).rejects.toThrow(/report_status_transition/);
  });

  it("hides reports from other companies", async () => {
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.reports WHERE organization_id = ${orgA}`,
    );
    expect(seen).toHaveLength(0);
    const member = await asUser(
      sql,
      contributor,
      (tx) => tx`SELECT id FROM public.reports WHERE organization_id = ${orgA}`,
    );
    expect(member).toHaveLength(2);
  });

  it("shows anyone only the public fields, and the status", async () => {
    const v = await verify("AAAA-BBBB-CCC2");
    expect(v).toMatchObject({
      status: "issued",
      legal_name: "A Logistics OOD",
      eik: "131468980",
      version: 2,
    });
    expect(v).not.toHaveProperty("snapshot");
    const old = await verify("AAAA-BBBB-CCC1");
    expect(old).toMatchObject({ status: "superseded", newer_code: "AAAA-BBBB-CCC2" });
    expect(await verify("ZZZZ-ZZZZ-ZZZZ")).toBeNull();
    const [views] =
      await sql`SELECT count(*)::int AS n FROM public.report_views WHERE ip_hash = 'ip-hash'`;
    expect(views!.n).toBe(2);
    // Anonymous visitors cannot read the table itself.
    const direct = await asUser(sql, null, (tx) => tx`SELECT id FROM public.reports`);
    expect(direct).toHaveLength(0);
  });

  it("lets an owner withdraw with a reason, once", async () => {
    const [r] = await sql`SELECT id FROM public.reports WHERE verify_code = 'AAAA-BBBB-CCC2'`;
    await expect(
      asUser(sql, contributor, (tx) => tx`SELECT public.revoke_report(${r!.id}, 'Wrong data')`),
    ).rejects.toThrow(/not_allowed/);
    await asUser(
      sql,
      owner,
      (tx) => tx`SELECT public.revoke_report(${r!.id}, '  Wrong fuel litres  ')`,
    );
    const [row] =
      await sql`SELECT status, revoke_reason, revoked_by FROM public.reports WHERE id = ${r!.id}`;
    expect(row).toMatchObject({
      status: "revoked",
      revoke_reason: "Wrong fuel litres",
      revoked_by: owner,
    });
    await expect(
      asUser(sql, owner, (tx) => tx`SELECT public.revoke_report(${r!.id}, 'Again')`),
    ).rejects.toThrow(/already_revoked/);
    expect(await verify("AAAA-BBBB-CCC2")).toMatchObject({ status: "revoked" });
  });

  it("refuses a back-dated issue date", async () => {
    await expect(
      issue(owner, report(orgA, 3, "AAAA-BBBB-CCC4", { issued_at: "2019-01-01T00:00:00Z" })),
    ).rejects.toThrow(/issued_at_not_now/);
  });

  it("says expired once the valid-until date has passed", async () => {
    await sql`INSERT INTO public.reports (organization_id, kind, period_from, period_to, locale, version, status, snapshot, snapshot_hash, verify_code, issued_at, valid_until)
      VALUES (${orgA}, 'esg_passport', '2019-01-01', '2019-12-31', 'bg', 1, 'issued', '{}', ${HASH}, 'AAAA-BBBB-CCC5', '2019-06-01', '2020-06-01')`;
    expect(await verify("AAAA-BBBB-CCC5")).toMatchObject({ status: "expired" });
  });
});
