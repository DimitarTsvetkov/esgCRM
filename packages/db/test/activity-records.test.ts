// Activity records (step 1.5): quantities, one per payment, and isolation between companies.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("activity records", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let txA: string;
  let txB: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const addTx = async (org: string, hash: string) => {
    const [r] = await sql`
      INSERT INTO public.transactions (organization_id, booked_at, amount, currency, amount_eur, direction, description, dedupe_hash)
      VALUES (${org}, '2025-03-02', '150', 'EUR', '150', 'out', 'Дизел', ${hash})
      RETURNING id`;
    return r!.id as string;
  };
  const record = (org: string, extra: Record<string, unknown> = {}) => ({
    organization_id: org,
    activity_type: "fuel.diesel",
    category_code: "fuel.diesel",
    quantity: "100",
    unit: "l",
    period_from: "2025-03-01",
    period_to: "2025-03-31",
    ...extra,
  });
  const insert = (userId: string, row: Record<string, unknown>) =>
    asUser(sql, userId, async (tx) => {
      const [r] = await tx`INSERT INTO public.activity_records ${tx(row)} RETURNING id`;
      return r!.id as string;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${viewer}, 'viewer')`;
    txA = await addTx(orgA, "a1");
    txB = await addTx(orgB, "b1");
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("has the taxonomy v2 categories", async () => {
    const rows =
      await sql`SELECT code FROM public.esg_categories WHERE taxonomy_version = 2 ORDER BY sort_order`;
    expect(rows.map((r) => r.code)).toEqual(["fuel.cng_vehicle", "heat.other_fuels"]);
  });

  it("stores a quantity linked to a payment, once", async () => {
    const id = await insert(owner, record(orgA, { transaction_id: txA }));
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(insert(owner, record(orgA, { transaction_id: txA }))).rejects.toThrow(
      /activity_records_transaction_key/,
    );
  });

  it("rejects nonsense quantities and periods", async () => {
    await expect(insert(owner, record(orgA, { quantity: "0" }))).rejects.toThrow(
      /activity_records_quantity_positive/,
    );
    await expect(
      insert(owner, record(orgA, { period_from: "2025-04-01", period_to: "2025-03-01" })),
    ).rejects.toThrow(/activity_records_period/);
  });

  it("does not let a viewer write, or anyone link another company's payment", async () => {
    await expect(insert(viewer, record(orgA))).rejects.toThrow(RLS_ERROR);
    await expect(insert(owner, record(orgA, { transaction_id: txB }))).rejects.toThrow(RLS_ERROR);
    await expect(insert(stranger, record(orgA))).rejects.toThrow(RLS_ERROR);
  });

  it("keeps each company's quantities private, and lets editors correct and remove them", async () => {
    const id = await insert(owner, record(orgA));
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.activity_records WHERE organization_id = ${orgA}`,
    );
    expect(seen).toHaveLength(0);
    const viewerSees = await asUser(
      sql,
      viewer,
      (tx) => tx`SELECT id FROM public.activity_records WHERE id = ${id}`,
    );
    expect(viewerSees).toHaveLength(1);
    await asUser(
      sql,
      owner,
      (tx) => tx`UPDATE public.activity_records SET quantity = 120 WHERE id = ${id}`,
    );
    const [r] = await sql`SELECT quantity FROM public.activity_records WHERE id = ${id}`;
    expect(r!.quantity).toBe("120.000000");
    await asUser(sql, owner, (tx) => tx`DELETE FROM public.activity_records WHERE id = ${id}`);
    const [n] = await sql`SELECT count(*)::int AS n FROM public.activity_records WHERE id = ${id}`;
    expect(n!.n).toBe(0);
    // A company's own records stay its own.
    await expect(insert(stranger, record(orgB, { transaction_id: txB }))).resolves.toBeTruthy();
  });
});
