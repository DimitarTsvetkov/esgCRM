// Data requests (step 2.4): a bank asks a company for ESG data; the company shares a passport.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("data requests", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let banker: string;
  let bankViewer: string;
  let smeOwner: string;
  let smeContributor: string;
  let otherSmeOwner: string;
  let stranger: string;
  let bank: string;
  let sme: string;
  let otherSme: string;
  let strangerBank: string;
  let report: string;
  let otherReport: string;

  const createOrg = (userId: string, name: string, type: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.create_organization(${name}, ${type}::public.organization_type) AS id`;
      return row!.id as string;
    });
  const account = (userId: string, org: string, name: string, eik: string | null) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`
        INSERT INTO public.crm_accounts (owner_org_id, name, eik, created_by)
        VALUES (${org}, ${name}, ${eik}, ${userId}) RETURNING id`;
      return row!.id as string;
    });
  const request = (userId: string, org: string, acc: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`
        INSERT INTO public.data_requests (requester_org_id, recipient_account_id, template, reporting_year, due_date, created_by)
        VALUES (${org}, ${acc}, 'carbon_snapshot', 2025, '2027-01-31', ${userId})
        RETURNING id`;
      return row!.id as string;
    });
  const asRow = async (id: string) =>
    (await sql`SELECT * FROM public.data_requests WHERE id = ${id}`)[0]!;
  const respond = (
    userId: string,
    id: string,
    action: string,
    reportId: string | null = null,
    note: string | null = null,
  ) =>
    asUser(
      sql,
      userId,
      (tx) =>
        tx`SELECT public.respond_to_data_request(${id}, ${action}, ${reportId}, ${JSON.stringify({ score: 62 })}::jsonb, ${note}) AS s`,
    ).then((r) => r[0]!.s as string);
  const decide = (userId: string, id: string, action: string, note: string | null = null) =>
    asUser(
      sql,
      userId,
      (tx) => tx`SELECT public.decide_data_request(${id}, ${action}, ${note}) AS s`,
    ).then((r) => r[0]!.s as string);
  const issue = async (org: string, by: string) => {
    const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const part = () =>
      Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * 32)]).join("");
    const code = `${part()}-${part()}-${part()}`;
    const [row] = await sql`
      INSERT INTO public.reports (organization_id, kind, period_from, period_to, locale, version, status,
        snapshot, snapshot_hash, verify_code, issued_at, valid_until, issued_by)
      VALUES (${org}, 'esg_passport', '2025-01-01', '2025-12-31', 'bg', 1, 'issued', '{}'::jsonb,
        ${"a".repeat(64)}, ${code}, now(), current_date + 365, ${by}) RETURNING id`;
    return row!.id as string;
  };

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    banker = await createUser(sql);
    bankViewer = await createUser(sql);
    smeOwner = await createUser(sql);
    smeContributor = await createUser(sql);
    otherSmeOwner = await createUser(sql);
    stranger = await createUser(sql);
    bank = await createOrg(banker, "Демо Банк АД", "bank");
    strangerBank = await createOrg(stranger, "Друга Банк АД", "bank");
    sme = await createOrg(smeOwner, "Бързи Пратки ЕООД", "sme");
    otherSme = await createOrg(otherSmeOwner, "Друга фирма ЕООД", "sme");
    await sql`UPDATE public.organizations SET eik = '831642181' WHERE id = ${sme}`;
    await sql`UPDATE public.organizations SET eik = '175074752' WHERE id = ${otherSme}`;
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${bank}, ${bankViewer}, 'viewer'), (${sme}, ${smeContributor}, 'contributor')`;
    await sql`INSERT INTO public.subscriptions (organization_id, plan, "interval", status) VALUES (${sme}, 'growth', 'year', 'active')
      ON CONFLICT (organization_id) DO UPDATE SET plan = 'growth', "interval" = 'year', status = 'active'`;
    report = await issue(sme, smeOwner);
    otherReport = await issue(otherSme, otherSmeOwner);
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("goes straight to the inbox of the SME with the same ЕИК, with the bank's name", async () => {
    const acc = await account(banker, bank, "Бързи Пратки", "831642181");
    const id = await request(banker, bank, acc);
    const r = await asRow(id);
    expect(r.recipient_org_id).toBe(sme);
    expect(r.requester_name).toBe("Демо Банк АД");
    expect(r.status).toBe("sent");
    expect(r.token).toMatch(/^[0-9a-f]{64}$/);
    const inbox = await asUser(
      sql,
      smeContributor,
      (tx) => tx`SELECT id FROM public.data_requests`,
    );
    expect(inbox.map((x) => x.id)).toEqual([id]);
    const others = await asUser(
      sql,
      otherSmeOwner,
      (tx) => tx`SELECT id FROM public.data_requests`,
    );
    expect(others).toHaveLength(0);
  });

  it("viewers and strangers cannot send requests; nobody can change one directly", async () => {
    const acc = await account(banker, bank, "Viewer test", null);
    await expect(request(bankViewer, bank, acc)).rejects.toThrow(RLS_ERROR);
    await expect(request(stranger, bank, acc)).rejects.toThrow(RLS_ERROR);
    const id = await request(banker, bank, acc);
    const changed = await asUser(
      sql,
      banker,
      (tx) => tx`UPDATE public.data_requests SET status = 'accepted' WHERE id = ${id} RETURNING id`,
    );
    expect(changed).toHaveLength(0);
  });

  it("the full answer: open, start, submit a passport, accept", async () => {
    // Same ЕИК twice in one CRM is refused, so use another bank for this account.
    await expect(account(banker, bank, "Пълен цикъл", "831642181")).rejects.toThrow();
    const acc2 = await account(stranger, strangerBank, "Пълен цикъл", "831642181");
    const req = await request(stranger, strangerBank, acc2);

    // Before sharing, the bank cannot see the passport.
    const before = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.reports WHERE id = ${report}`,
    );
    expect(before).toHaveLength(0);

    expect(await respond(smeContributor, req, "open")).toBe("opened");
    expect(await respond(smeContributor, req, "start")).toBe("in_progress");
    await expect(respond(smeContributor, req, "submit", report)).rejects.toThrow(/not_allowed/);
    await expect(respond(smeOwner, req, "submit", otherReport)).rejects.toThrow(
      /report_not_shareable/,
    );
    expect(await respond(smeOwner, req, "submit", report)).toBe("submitted");

    const after = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.reports WHERE id = ${report}`,
    );
    expect(after).toHaveLength(1);
    const [linked] = await sql`SELECT linked_org_id FROM public.crm_accounts WHERE id = ${acc2}`;
    expect(linked!.linked_org_id).toBe(sme);
    // Another bank still sees nothing.
    const bankSees = await asUser(
      sql,
      banker,
      (tx) => tx`SELECT id FROM public.reports WHERE id = ${report}`,
    );
    expect(bankSees).toHaveLength(0);

    await expect(decide(stranger, req, "reject")).rejects.toThrow(/reason_required/);
    expect(await decide(stranger, req, "accept")).toBe("accepted");
    await expect(decide(stranger, req, "withdraw")).rejects.toThrow(/invalid_transition/);

    const events = await asUser(
      sql,
      stranger,
      (tx) =>
        tx`SELECT type, actor_user_id, payload FROM public.activities WHERE related_id = ${acc2} AND type LIKE 'request.%' ORDER BY occurred_at`,
    );
    expect(events.map((e) => e.type)).toEqual([
      "request.sent",
      "request.opened",
      "request.in_progress",
      "request.submitted",
      "request.accepted",
    ]);
    expect(events[1]!.actor_user_id).toBeNull();
    expect(events[1]!.payload.byCompany).toBe(true);
    expect(events[4]!.actor_user_id).toBe(stranger);
  });

  it("a link adds the request to the right company only", async () => {
    const acc = await account(banker, bank, "По линк ООД", null);
    const id = await request(banker, bank, acc);
    const { token, recipient_org_id } = await asRow(id);
    expect(recipient_org_id).toBeNull();

    const preview = await asUser(
      sql,
      otherSmeOwner,
      (tx) => tx`SELECT * FROM public.get_data_request(${token})`,
    );
    expect(preview[0]).toMatchObject({ requester_name: "Демо Банк АД", claimed: false });

    await expect(
      asUser(sql, smeContributor, (tx) => tx`SELECT public.claim_data_request(${token}, ${sme})`),
    ).rejects.toThrow(/not_allowed/);
    await expect(
      asUser(sql, banker, (tx) => tx`SELECT public.claim_data_request(${token}, ${bank})`),
    ).rejects.toThrow(/not_allowed/);
    await asUser(
      sql,
      otherSmeOwner,
      (tx) => tx`SELECT public.claim_data_request(${token}, ${otherSme})`,
    );
    expect((await asRow(id)).recipient_org_id).toBe(otherSme);
    await expect(
      asUser(sql, smeOwner, (tx) => tx`SELECT public.claim_data_request(${token}, ${sme})`),
    ).rejects.toThrow(/request_claimed/);
  });

  it("an ЕИК mismatch blocks claiming", async () => {
    const acc = await account(banker, bank, "Грешен ЕИК", "175074752");
    const id = await request(banker, bank, acc);
    // Delivered to otherSme by ЕИК; claiming for sme is refused either way.
    const { token } = await asRow(id);
    await expect(
      asUser(sql, smeOwner, (tx) => tx`SELECT public.claim_data_request(${token}, ${sme})`),
    ).rejects.toThrow(/request_claimed|request_eik_mismatch/);
  });

  it("the company can decline with a reason, and the bank can withdraw an open request", async () => {
    const acc = await account(banker, bank, "Отказ ООД", null);
    const id = await request(banker, bank, acc);
    const { token } = await asRow(id);
    await asUser(sql, smeOwner, (tx) => tx`SELECT public.claim_data_request(${token}, ${sme})`);
    await expect(respond(smeOwner, id, "decline")).rejects.toThrow(/reason_required/);
    expect(await respond(smeOwner, id, "decline", null, "Нямаме данни за 2025.")).toBe("declined");
    await expect(decide(banker, id, "withdraw")).rejects.toThrow(/invalid_transition/);

    const id2 = await request(banker, bank, acc);
    await expect(decide(bankViewer, id2, "withdraw")).rejects.toThrow(/not_allowed/);
    expect(await decide(banker, id2, "withdraw")).toBe("withdrawn");
  });

  it("a rejected answer can be submitted again", async () => {
    const acc = await account(banker, bank, "Отново ООД", null);
    const id = await request(banker, bank, acc);
    const { token } = await asRow(id);
    await asUser(sql, smeOwner, (tx) => tx`SELECT public.claim_data_request(${token}, ${sme})`);
    await respond(smeOwner, id, "submit", report);
    expect(await decide(banker, id, "reject", "Липсва Обхват 3.")).toBe("rejected");
    expect((await asRow(id)).response_note).toBe("Липсва Обхват 3.");
    expect(await respond(smeOwner, id, "submit", report)).toBe("submitted");
    expect((await asRow(id)).response_note).toBeNull();
  });
});
