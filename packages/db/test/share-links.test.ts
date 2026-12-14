// Share links (step 2.5): an SME sends its ESG Passport to anyone by link.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const part = () =>
  Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join("");

describe.skipIf(!TEST_DATABASE_URL)("share links", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let contributor: string;
  let stranger: string;
  let org: string;
  let otherOrg: string;
  let passport: string;
  let otherPassport: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  let version = 0;
  const issue = async (o: string, by: string, validUntil = "current_date + 365") => {
    version += 1;
    const [row] = await sql.unsafe(
      `INSERT INTO public.reports (organization_id, kind, period_from, period_to, locale, version, status,
         snapshot, snapshot_hash, verify_code, issued_at, valid_until, issued_by)
       VALUES ($1, 'esg_passport', '2025-01-01', '2025-12-31', 'bg', ${version}, 'issued',
         '{"company": {"legalName": "Бързи Пратки ЕООД", "eik": "831642181"}, "totals": {"totalKg": "1000"}}'::jsonb,
         $2, $3, now(), ${validUntil}, $4) RETURNING id`,
      [o, "a".repeat(64), `${part()}-${part()}-${part()}`, by],
    );
    return row!.id as string;
  };
  const create = (
    userId: string,
    o: string,
    report: string,
    expires = "now() + interval '30 days'",
  ) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx.unsafe(
        `INSERT INTO public.share_links (organization_id, report_id, label, expires_at, created_by)
         VALUES ($1, $2, '  Банка ДСК  ', ${expires}, $3) RETURNING id, token, label, expires_at`,
        [o, report, userId],
      );
      return row as unknown as { id: string; token: string; label: string; expires_at: Date };
    });
  const open = (token: string) =>
    asUser(sql, null, async (tx) => {
      const [row] = await tx`SELECT public.open_share_link(${token}, ${"ip"}, ${"ua"}) AS v`;
      return row!.v as Record<string, unknown> | null;
    });
  const pdfRow = (token: string) =>
    asUser(sql, null, (tx) => tx`SELECT id, snapshot FROM public.share_link_report(${token})`);

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    contributor = await createUser(sql);
    stranger = await createUser(sql);
    org = await createOrg(owner, "Бързи Пратки ЕООД");
    otherOrg = await createOrg(stranger, "Друга фирма ЕООД");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role)
      VALUES (${org}, ${contributor}, 'contributor')`;
    passport = await issue(org, owner);
    otherPassport = await issue(otherOrg, stranger);
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("owners create a link; the token is made by the database and the label trimmed", async () => {
    const link = await create(owner, org, passport);
    expect(link.token).toMatch(/^[0-9a-f]{64}$/);
    expect(link.label).toBe("Банка ДСК");
    const seen = await asUser(sql, contributor, (tx) => tx`SELECT id FROM public.share_links`);
    expect(seen).toHaveLength(0);
    const strangers = await asUser(sql, stranger, (tx) => tx`SELECT id FROM public.share_links`);
    expect(strangers).toHaveLength(0);
  });

  it("only owners and admins, only their own valid passport", async () => {
    await expect(create(contributor, org, passport)).rejects.toThrow(RLS_ERROR);
    await expect(create(stranger, org, passport)).rejects.toThrow(RLS_ERROR);
    await expect(create(owner, org, otherPassport)).rejects.toThrow(/report_not_shareable/);
    await expect(create(owner, org, passport, "now() - interval '1 day'")).rejects.toThrow(
      /share_expiry_invalid/,
    );
    const old = await issue(org, owner, "current_date - 1");
    await expect(create(owner, org, old)).rejects.toThrow(/report_not_shareable/);
  });

  it("a link never outlives the passport", async () => {
    const short = await issue(org, owner, "current_date + 10");
    const link = await create(owner, org, short, "now() + interval '400 days'");
    const days = (new Date(link.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(9);
    expect(days).toBeLessThan(12);
  });

  it("needs a plan with share links (Growth or trial)", async () => {
    await sql`UPDATE public.subscriptions SET plan = 'starter', interval = 'year', status = 'active'
      WHERE organization_id = ${org}`;
    await expect(create(owner, org, passport)).rejects.toThrow(RLS_ERROR);
    await sql`UPDATE public.subscriptions SET plan = 'growth' WHERE organization_id = ${org}`;
    await create(owner, org, passport);
  });

  it("anyone with the link sees the passport, and the view is counted", async () => {
    const link = await create(owner, org, passport);
    const v = await open(link.token);
    expect(v).toMatchObject({
      state: "open",
      legal_name: "Бързи Пратки ЕООД",
      report_status: "issued",
    });
    await open(link.token);
    const views = await asUser(
      sql,
      owner,
      (tx) => tx`SELECT count(*)::int AS n FROM public.share_link_views WHERE link_id = ${link.id}`,
    );
    expect(views[0]!.n).toBe(2);
    expect(await pdfRow(link.token)).toHaveLength(1);
    expect(await open("0".repeat(64))).toBeNull();
    expect(await open("short")).toBeNull();
    // Anonymous visitors can't list links or views.
    expect(await asUser(sql, null, (tx) => tx`SELECT id FROM public.share_links`)).toHaveLength(0);
    expect(
      await asUser(sql, null, (tx) => tx`SELECT id FROM public.share_link_views`),
    ).toHaveLength(0);
  });

  it("a revoked or expired link shows nothing about the company", async () => {
    const link = await create(owner, org, passport);
    await expect(
      asUser(sql, contributor, (tx) => tx`SELECT public.revoke_share_link(${link.id})`),
    ).rejects.toThrow(/not_allowed/);
    await asUser(sql, owner, (tx) => tx`SELECT public.revoke_share_link(${link.id})`);
    expect(await open(link.token)).toEqual({ state: "revoked" });
    expect(await pdfRow(link.token)).toHaveLength(0);

    const later = await create(owner, org, passport);
    await sql`ALTER TABLE public.share_links DISABLE TRIGGER USER`;
    await sql`UPDATE public.share_links SET expires_at = now() - interval '1 minute' WHERE id = ${later.id}`;
    await sql`ALTER TABLE public.share_links ENABLE TRIGGER USER`;
    expect(await open(later.token)).toEqual({ state: "expired" });
  });

  it("links can't be changed or deleted directly", async () => {
    const link = await create(owner, org, passport);
    const changed = await asUser(
      sql,
      owner,
      (tx) =>
        tx`UPDATE public.share_links SET expires_at = now() + interval '9 years' WHERE id = ${link.id} RETURNING id`,
    );
    expect(changed).toHaveLength(0);
    const deleted = await asUser(
      sql,
      owner,
      (tx) => tx`DELETE FROM public.share_links WHERE id = ${link.id} RETURNING id`,
    );
    expect(deleted).toHaveLength(0);
  });

  it("a revoked passport behind an open link says so and offers no PDF", async () => {
    const p = await issue(org, owner);
    const link = await create(owner, org, p);
    await sql`UPDATE public.reports SET status = 'revoked', revoked_at = now(), revoke_reason = 'Грешни данни'
      WHERE id = ${p}`;
    expect(await open(link.token)).toMatchObject({ state: "open", report_status: "revoked" });
    expect(await pdfRow(link.token)).toHaveLength(0);
  });
});
