// Notifications and emails (step 2.8): written by triggers and the daily scan, read by their owner.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const PERMISSION = /permission denied|row-level security/;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const part = () =>
  Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join("");

describe.skipIf(!TEST_DATABASE_URL)("notifications", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let admin: string;
  let contributor: string;
  let stranger: string;
  let org: string;
  let otherOrg: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  let version = 0;
  const issue = async (o: string, by: string, validUntil: string) => {
    version += 1;
    const [row] = await sql.unsafe(
      `INSERT INTO public.reports (organization_id, kind, period_from, period_to, locale, version, status,
         snapshot, snapshot_hash, verify_code, issued_at, valid_until, issued_by)
       VALUES ($1, 'esg_passport', '2025-01-01', '2025-12-31', 'bg', ${version}, 'issued',
         '{"company": {"legalName": "Бързи Пратки ЕООД"}}'::jsonb,
         $2, $3, now(), ${validUntil}, $4) RETURNING id`,
      [o, "a".repeat(64), `${part()}-${part()}-${part()}`, by],
    );
    return row!.id as string;
  };
  const mine = (userId: string) =>
    asUser(
      sql,
      userId,
      (tx) => tx`SELECT id, kind, payload, read_at FROM public.notifications ORDER BY created_at`,
    );
  const scan = async (at = "now()") => {
    const [row] = await sql.unsafe(`SELECT public.scan_notifications(${at}) AS n`);
    return row!.n as number;
  };

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    admin = await createUser(sql);
    contributor = await createUser(sql);
    stranger = await createUser(sql);
    org = await createOrg(owner, "Бързи Пратки ЕООД");
    otherOrg = await createOrg(stranger, "Друга фирма ЕООД");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role)
      VALUES (${org}, ${admin}, 'admin'), (${org}, ${contributor}, 'contributor')`;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("an issued passport notifies the other owners and admins, not the issuer", async () => {
    const report = await issue(org, owner, "current_date + 365");
    const forAdmin = await mine(admin);
    expect(forAdmin.map((n) => n.kind)).toEqual(["report_issued"]);
    expect(forAdmin[0]!.payload).toMatchObject({
      reportId: report,
      kind: "esg_passport",
      year: 2025,
    });
    expect(await mine(owner)).toHaveLength(0);
    expect(await mine(contributor)).toHaveLength(0);
    expect(await mine(stranger)).toHaveLength(0);
  });

  it("a viewed share link notifies once per link per day", async () => {
    const report = await issue(org, owner, "current_date + 365");
    const link = await asUser(sql, owner, async (tx) => {
      const [row] =
        await tx`INSERT INTO public.share_links (organization_id, report_id, label, expires_at, created_by)
        VALUES (${org}, ${report}, 'Банка ДСК', now() + interval '30 days', ${owner}) RETURNING token`;
      return row!.token as string;
    });
    for (let i = 0; i < 3; i++) {
      await asUser(sql, null, (tx) => tx`SELECT public.open_share_link(${link}, 'ip', 'ua')`);
    }
    const viewed = (await mine(owner)).filter((n) => n.kind === "share_link_viewed");
    expect(viewed).toHaveLength(1);
    expect(viewed[0]!.payload).toMatchObject({ label: "Банка ДСК" });
  });

  it("people can only read and mark their own notifications", async () => {
    const [n] = await mine(admin);
    await asUser(
      sql,
      stranger,
      (tx) => tx`UPDATE public.notifications SET read_at = now() WHERE id = ${n!.id}`,
    );
    expect((await mine(admin))[0]!.read_at).toBeNull();
    await asUser(
      sql,
      admin,
      (tx) => tx`UPDATE public.notifications SET read_at = now() WHERE id = ${n!.id}`,
    );
    expect((await mine(admin))[0]!.read_at).not.toBeNull();
    await expect(
      asUser(
        sql,
        admin,
        (tx) => tx`UPDATE public.notifications SET kind = 'data_stale' WHERE id = ${n!.id}`,
      ),
    ).rejects.toThrow(PERMISSION);
    await expect(
      asUser(
        sql,
        admin,
        (tx) => tx`INSERT INTO public.notifications (organization_id, user_id, kind, dedupe_key)
          VALUES (${org}, ${admin}, 'data_stale', 'x')`,
      ),
    ).rejects.toThrow(PERMISSION);
    await expect(
      asUser(sql, admin, (tx) => tx`SELECT public.scan_notifications()`),
    ).rejects.toThrow(PERMISSION);
  });

  it("the scan reminds about expiry, trial end, due actions and stale data, once each", async () => {
    await issue(otherOrg, stranger, "current_date + 20");
    await sql`UPDATE public.subscriptions SET trial_ends_at = now() + interval '2 days'
      WHERE organization_id = ${otherOrg}`;
    const [action] =
      await sql`INSERT INTO public.plan_actions (organization_id, title, due_date, owner_user_id)
      VALUES (${otherOrg}, 'LED', current_date + 3, ${stranger}) RETURNING id`;
    await sql`INSERT INTO public.plan_actions (organization_id, title, due_date, status)
      VALUES (${otherOrg}, 'Old', current_date - 2, 'planned'), (${otherOrg}, 'Done', current_date - 2, 'done')`;
    await sql`INSERT INTO public.imports (organization_id, file_name, file_hash, file_size, format, status, created_at)
      VALUES (${otherOrg}, 'old.csv', repeat('a', 64), 10, 'csv', 'completed', now() - interval '60 days')`;

    const first = await scan();
    expect(first).toBeGreaterThanOrEqual(5);
    const kinds = (await mine(stranger)).map((n) => n.kind).sort();
    expect(kinds).toEqual([
      "action_due",
      "action_overdue",
      "data_stale",
      "passport_expiring",
      "trial_ending",
    ]);
    const due = (await mine(stranger)).find((n) => n.kind === "action_due");
    expect(due!.payload).toMatchObject({ actionId: action!.id, title: "LED" });
    expect(await scan()).toBe(0);
    // the other company's long-valid passports raise nothing for this org
    expect((await mine(owner)).some((n) => n.kind === "passport_expiring")).toBe(false);
  });

  it("expired passports are announced within a week, not later", async () => {
    const third = await createUser(sql);
    const o = await createOrg(third, "Трета ЕООД");
    await issue(o, third, "current_date - 3");
    await scan();
    expect((await mine(third)).map((n) => n.kind)).toContain("passport_expired");
    const fourth = await createUser(sql);
    const o2 = await createOrg(fourth, "Четвърта ЕООД");
    await issue(o2, fourth, "current_date - 30");
    await scan();
    expect((await mine(fourth)).map((n) => n.kind)).not.toContain("passport_expired");
  });

  it("emails follow each person's setting and are marked once sent", async () => {
    const instant =
      await sql`SELECT id, user_id, email FROM public.pending_notification_emails('instant')`;
    expect(instant.some((r) => r.user_id === stranger)).toBe(true);
    expect(instant.every((r) => String(r.email).endsWith("@example.com"))).toBe(true);

    await asUser(
      sql,
      stranger,
      (tx) => tx`INSERT INTO public.notification_settings (user_id, organization_id, email_mode)
        VALUES (${stranger}, ${otherOrg}, 'daily')`,
    );
    await expect(
      asUser(
        sql,
        stranger,
        (tx) => tx`INSERT INTO public.notification_settings (user_id, organization_id, email_mode)
          VALUES (${stranger}, ${org}, 'off')`,
      ),
    ).rejects.toThrow(PERMISSION);
    // Saving again is an upsert, as the app does it.
    await asUser(
      sql,
      stranger,
      (tx) => tx`INSERT INTO public.notification_settings (user_id, organization_id, email_mode)
        VALUES (${stranger}, ${otherOrg}, 'daily')
        ON CONFLICT (user_id, organization_id) DO UPDATE SET email_mode = excluded.email_mode`,
    );
    const after = (
      await sql`SELECT user_id FROM public.pending_notification_emails('instant')`
    ).map((r) => r.user_id);
    expect(after).not.toContain(stranger);
    const daily = await sql`SELECT id FROM public.pending_notification_emails('daily')`;
    expect(daily.length).toBeGreaterThan(0);
    const [marked] =
      await sql`SELECT public.mark_notifications_emailed(${daily.map((r) => r.id as string)}, 'sent') AS n`;
    expect(marked!.n).toBe(daily.length);
    expect(await sql`SELECT id FROM public.pending_notification_emails('daily')`).toHaveLength(0);
    await expect(
      asUser(
        sql,
        stranger,
        (tx) => tx`SELECT public.mark_notifications_emailed('{}'::uuid[], 'sent')`,
      ),
    ).rejects.toThrow(PERMISSION);
  });
});
