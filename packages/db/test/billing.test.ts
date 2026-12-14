// Billing (step 1.8): trial on sign-up, plan limits in the database, the invoice series.
import { LIMITS } from "@esg/billing";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const HASH = "b".repeat(64);

describe.skipIf(!TEST_DATABASE_URL)("billing", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let admin: string;
  let stranger: string;
  let org: string;
  let otherOrg: string;

  const createOrg = (userId: string, name: string, type = "sme") =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.create_organization(${name}, ${type}::public.organization_type) AS id`;
      return row!.id as string;
    });
  const invite = (userId: string, orgId: string, email: string) =>
    asUser(sql, userId, async (tx) => {
      await tx`SELECT public.create_invitation(${orgId}, ${email}, 'viewer')`;
    });
  const upload = (userId: string, orgId: string) =>
    asUser(sql, userId, async (tx) => {
      await tx`
        INSERT INTO public.imports (organization_id, file_name, file_hash, file_size, format, status, created_by)
        VALUES (${orgId}, 'a.csv', ${HASH}, 10, 'csv', 'completed', ${userId})`;
    });
  const asService = <T>(fn: (tx: postgres.TransactionSql) => Promise<T>) =>
    sql.begin(async (tx) => {
      await tx.unsafe("SET LOCAL ROLE service_role");
      return fn(tx);
    }) as Promise<T>;
  const invoice = (over: object = {}) => ({
    organization_id: org,
    issue_date: "2026-12-13",
    tax_event_date: "2026-12-13",
    currency: "EUR",
    seller: {
      name: "Seller OOD",
      eik: "131468980",
      vatNo: "BG131468980",
      address: "Sofia",
      country: "BG",
    },
    buyer: { name: "Buyer OOD", eik: "175074752", vatNo: null, address: "Sofia", country: "BG" },
    lines: [
      { code: "subscription.growth.year", quantity: 1, unitCents: 79000, amountCents: 79000 },
    ],
    subtotal_cents: 79000,
    vat_cents: 15800,
    total_cents: 94800,
    vat_rate: "20.00",
    vat_treatment: "standard",
    paid_at: "2026-12-13T08:00:00Z",
    stripe_invoice_id: "in_1",
    ...over,
  });
  const record = (inv: object) =>
    asService(async (tx) => {
      const [row] = await tx`SELECT * FROM public.record_invoice(${JSON.stringify(inv)}::jsonb)`;
      return row as { id: string; number: string; created: boolean };
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    admin = await createUser(sql);
    stranger = await createUser(sql);
    org = await createOrg(owner, "Billing Test OOD");
    otherOrg = await createOrg(stranger, "Other OOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${org}, ${admin}, 'admin')`;
  });
  afterAll(async () => teardown?.());

  it("starts a 14-day trial for every new SME, and none for partners", async () => {
    const [s] = await sql`
      SELECT plan, status, round(extract(epoch FROM trial_ends_at - now()) / 86400) AS days
      FROM public.subscriptions WHERE organization_id = ${org}`;
    expect(s).toMatchObject({ plan: "trial", status: "trialing", days: "14" });
    const partner = await createOrg(owner, "Partner OOD", "partner");
    const rows = await sql`SELECT 1 FROM public.subscriptions WHERE organization_id = ${partner}`;
    expect(rows).toHaveLength(0);
  });

  it("lets members read their own plan only, and nobody but the webhook change it", async () => {
    const mine = await asUser(
      sql,
      admin,
      (tx) => tx`SELECT organization_id FROM public.subscriptions`,
    );
    expect(mine.map((r) => r.organization_id)).toEqual([org]);
    await asUser(sql, owner, async (tx) => {
      const res =
        await tx`UPDATE public.subscriptions SET plan = 'growth', interval = 'year' RETURNING id`;
      expect(res).toHaveLength(0);
    });
    const none = await asUser(sql, owner, (tx) => tx`SELECT 1 FROM public.stripe_events`);
    expect(none).toHaveLength(0);
  });

  it("uses the same people limits as packages/billing", async () => {
    for (const plan of ["trial", "starter", "growth"] as const) {
      await sql`UPDATE public.subscriptions SET plan = ${plan}, interval = ${plan === "trial" ? null : "year"}
        WHERE organization_id = ${org}`;
      const [r] = await sql`SELECT private.member_limit(${org}) AS n`;
      expect(r!.n, plan).toBe(LIMITS[plan].members);
    }
    await sql`UPDATE public.subscriptions SET plan = 'trial', interval = NULL WHERE organization_id = ${org}`;
  });

  it("stops invitations at the plan's limit (members + open invitations)", async () => {
    await sql`UPDATE public.subscriptions SET plan = 'starter', interval = 'year', status = 'active'
      WHERE organization_id = ${org}`;
    // Owner + admin = 2 = Starter's limit.
    await expect(invite(owner, org, "third@example.com")).rejects.toThrow(/member_limit/);
    await sql`UPDATE public.subscriptions SET plan = 'growth' WHERE organization_id = ${org}`;
    await invite(owner, org, "third@example.com");
    await invite(owner, org, "third@example.com"); // re-inviting the same address is fine
    await invite(owner, org, "fourth@example.com");
    await invite(owner, org, "fifth@example.com");
    await expect(invite(owner, org, "sixth@example.com")).rejects.toThrow(/member_limit/);
  });

  it("blocks new uploads after the trial ends, but keeps the data readable", async () => {
    await upload(stranger, otherOrg);
    await sql`UPDATE public.subscriptions SET trial_ends_at = now() - interval '1 minute'
      WHERE organization_id = ${otherOrg}`;
    await expect(upload(stranger, otherOrg)).rejects.toThrow(/plan_required/);
    const rows = await asUser(sql, stranger, (tx) => tx`SELECT id FROM public.imports`);
    expect(rows).toHaveLength(1);
    await sql`UPDATE public.subscriptions SET plan = 'starter', interval = 'year', status = 'past_due'
      WHERE organization_id = ${otherOrg}`;
    await upload(stranger, otherOrg); // access stays open while Stripe retries a payment
    await sql`UPDATE public.subscriptions SET status = 'canceled' WHERE organization_id = ${otherOrg}`;
    await expect(upload(stranger, otherOrg)).rejects.toThrow(/plan_required/);
  });

  it("numbers invoices 0000000001, 0000000002… and returns the same one for a repeat", async () => {
    const first = await record(invoice());
    expect(first).toMatchObject({ number: "0000000001", created: true });
    const again = await record(invoice());
    expect(again).toEqual({ ...first, created: false });
    const second = await record(invoice({ stripe_invoice_id: "in_2" }));
    expect(second.number).toBe("0000000002");
  });

  it("continues from the number set for the series", async () => {
    await sql`UPDATE public.invoice_series SET next_number = 1500`;
    expect((await record(invoice({ stripe_invoice_id: "in_3" }))).number).toBe("0000001500");
  });

  it("leaves no gap when an invoice is rejected", async () => {
    await expect(
      record(invoice({ stripe_invoice_id: "in_bad", total_cents: 1 })),
    ).rejects.toThrow();
    expect((await record(invoice({ stripe_invoice_id: "in_4" }))).number).toBe("0000001501");
  });

  it("is callable only by the webhook (service role)", async () => {
    await expect(
      asUser(
        sql,
        owner,
        (tx) => tx`SELECT * FROM public.record_invoice(${JSON.stringify(invoice())}::jsonb)`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("shows invoices to owners only", async () => {
    const asOwner = await asUser(sql, owner, (tx) => tx`SELECT number FROM public.invoices`);
    expect(asOwner).toHaveLength(4);
    expect(await asUser(sql, admin, (tx) => tx`SELECT number FROM public.invoices`)).toHaveLength(
      0,
    );
    expect(
      await asUser(sql, stranger, (tx) => tx`SELECT number FROM public.invoices`),
    ).toHaveLength(0);
  });

  it("never changes or deletes an invoice, and keeps it when the organisation goes", async () => {
    await expect(sql`UPDATE public.invoices SET total_cents = 1`).rejects.toThrow(
      /invoices_are_permanent/,
    );
    await expect(sql`DELETE FROM public.invoices`).rejects.toThrow(/invoices_are_permanent/);
    await sql`DELETE FROM public.organizations WHERE id = ${org}`;
    const rows = await sql`SELECT organization_id, buyer->>'name' AS buyer FROM public.invoices`;
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.organization_id === null && r.buyer === "Buyer OOD")).toBe(true);
  });
});
