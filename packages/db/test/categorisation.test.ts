// Categorisation (step 1.3): taxonomy rows, apply_categorizations(), rules and isolation.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CATEGORIES, TAXONOMY_VERSION } from "../../factors/src/taxonomy";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("categorisation", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let txFuel: string;
  let txSalary: string;
  let txB: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const addTx = async (org: string, description: string, hash: string) => {
    const [r] = await sql`
      INSERT INTO public.transactions (organization_id, booked_at, amount, currency, amount_eur, direction, description, counterparty_norm, dedupe_hash)
      VALUES (${org}, '2026-03-02', '100', 'EUR', '100', 'out', ${description}, 'ТРАНС ГОРИВО', ${hash})
      RETURNING id`;
    return r!.id as string;
  };
  const apply = (userId: string, items: object[]) =>
    asUser(sql, userId, async (tx) => {
      const [r] =
        await tx`SELECT public.apply_categorizations(${JSON.stringify(items)}::jsonb) AS n`;
      return r!.n as number;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${viewer}, 'viewer')`;
    txFuel = await addTx(orgA, "Дизел", "a1");
    txSalary = await addTx(orgA, "Заплати март", "a2");
    txB = await addTx(orgB, "Дизел", "b1");
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("stores the same taxonomy as packages/factors", async () => {
    const rows =
      await sql`SELECT code, name_bg, name_en, scope, s3_category, excluded, taxonomy_version FROM public.esg_categories ORDER BY sort_order`;
    expect(rows.map((r) => r.taxonomy_version)).toEqual(CATEGORIES.map((c) => c.since));
    expect(
      rows.map((r) => [r.code, r.name_bg, r.name_en, r.scope, r.s3_category, r.excluded]),
    ).toEqual(
      CATEGORIES.map((c) => [c.code, c.nameBg, c.nameEn, c.scope, c.s3Category, c.excluded]),
    );
    expect(Math.max(...rows.map((r) => r.taxonomy_version as number))).toBe(TAXONOMY_VERSION);
  });

  it("records a decision and marks excluded categories", async () => {
    const n = await apply(owner, [
      {
        transaction_id: txFuel,
        category_code: "fuel.diesel",
        source: "rule_global",
        status: "auto",
        confidence: 0.95,
        reason: "Diesel",
      },
      {
        transaction_id: txSalary,
        category_code: "excluded.payroll",
        source: "rule_global",
        status: "auto",
        confidence: 0.95,
      },
    ]);
    expect(n).toBe(2);
    const rows =
      await sql`SELECT id, category_code, categorization_status, excluded, exclusion_reason FROM public.transactions WHERE organization_id = ${orgA} ORDER BY dedupe_hash`;
    expect(
      rows.map((r) => [r.category_code, r.categorization_status, r.excluded, r.exclusion_reason]),
    ).toEqual([
      ["fuel.diesel", "auto", false, null],
      ["excluded.payroll", "auto", true, "excluded.payroll"],
    ]);
  });

  it("keeps history, and an automatic decision never replaces a person's", async () => {
    await apply(owner, [
      {
        transaction_id: txFuel,
        category_code: "fuel.petrol",
        source: "user",
        status: "confirmed",
        confidence: 1,
      },
    ]);
    const n = await apply(owner, [
      {
        transaction_id: txFuel,
        category_code: "fuel.diesel",
        source: "ai",
        status: "auto",
        confidence: 0.99,
      },
    ]);
    expect(n).toBe(0);
    const history =
      await sql`SELECT category_code, source, is_current, decided_by FROM public.categorizations WHERE transaction_id = ${txFuel} ORDER BY decided_at, is_current`;
    expect(history.map((h) => [h.category_code, h.source, h.is_current])).toEqual([
      ["fuel.diesel", "rule_global", false],
      ["fuel.petrol", "user", true],
    ]);
    expect(history[1]!.decided_by).toBe(owner);
  });

  it("refuses unknown categories", async () => {
    await expect(
      apply(owner, [
        { transaction_id: txFuel, category_code: "made.up", source: "user", status: "confirmed" },
      ]),
    ).rejects.toThrow(/unknown_category/);
  });

  it("viewers and other companies cannot categorise", async () => {
    await expect(
      apply(viewer, [
        {
          transaction_id: txSalary,
          category_code: "unknown",
          source: "user",
          status: "needs_review",
        },
      ]),
    ).rejects.toThrow(RLS_ERROR);
    // Another company's transaction is invisible: nothing happens.
    expect(
      await apply(owner, [
        { transaction_id: txB, category_code: "fuel.petrol", source: "user", status: "confirmed" },
      ]),
    ).toBe(0);
    const [b] = await sql`SELECT category_code FROM public.transactions WHERE id = ${txB}`;
    expect(b!.category_code).toBeNull();
  });

  it("rules belong to one company", async () => {
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`INSERT INTO public.categorization_rules (organization_id, counterparty_norm, category_code) VALUES (${orgA}, 'ТРАНС ГОРИВО', 'fuel.diesel')`,
    );
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.categorization_rules`,
    );
    expect(seen).toHaveLength(0);
    await expect(
      asUser(
        sql,
        viewer,
        (tx) =>
          tx`INSERT INTO public.categorization_rules (organization_id, counterparty_norm, category_code) VALUES (${orgA}, 'X', 'fuel.diesel')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
  });
});
