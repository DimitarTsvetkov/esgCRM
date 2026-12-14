// Platform staff (step 2.10): roles apart from tenants, consented and time-limited support access,
// break-glass with a second approval, suspension, and the staff audit log.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

describe.skipIf(!TEST_DATABASE_URL)("platform staff", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let pOwner: string;
  let pAdmin: string;
  let agent: string;
  let steward: string;
  let readonly: string;
  let owner: string;
  let viewer: string;
  let org: string;
  const REASON = "Клиентът пита защо липсват данни за 2025";

  const sites = (userId: string) =>
    asUser(sql, userId, (tx) => tx`SELECT id FROM public.sites WHERE organization_id = ${org}`);
  const addSite = (userId: string) =>
    asUser(
      sql,
      userId,
      (tx) => tx`INSERT INTO public.sites (organization_id, name) VALUES (${org}, 'Склад')`,
    );
  const call = <T = unknown>(userId: string, q: (tx: postgres.TransactionSql) => Promise<T>) =>
    asUser(sql, userId, q);
  const requestAccess = (userId: string, reason = REASON) =>
    call(userId, async (tx) => {
      const [r] = await tx`SELECT public.staff_request_access(${org}, ${reason}) AS id`;
      return r!.id as string;
    });
  const notes = async (userId: string) =>
    (
      await sql`SELECT kind FROM public.notifications WHERE user_id = ${userId} ORDER BY created_at`
    ).map((r) => r.kind as string);
  const tenantLog = async () =>
    (
      await sql`SELECT action FROM public.audit_log WHERE organization_id = ${org} ORDER BY created_at`
    ).map((r) => r.action as string);

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    const users = await Promise.all(Array.from({ length: 7 }, () => createUser(sql)));
    [pOwner, pAdmin, agent, steward, readonly, owner, viewer] = users as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    await sql`INSERT INTO public.platform_staff (user_id, role) VALUES
      (${pOwner}, 'platform_owner'), (${pAdmin}, 'platform_admin'), (${agent}, 'support_agent'),
      (${steward}, 'data_steward'), (${readonly}, 'support_readonly')`;
    org = await asUser(sql, owner, async (tx) => {
      const [row] = await tx`SELECT public.create_organization('Поддръжка ООД', 'sme') AS id`;
      return row!.id as string;
    });
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${org}, ${viewer}, 'viewer')`;
    await addSite(owner);
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("a staff role alone never reads a company's data", async () => {
    for (const s of [pOwner, pAdmin, agent, steward, readonly]) {
      expect(await sites(s)).toHaveLength(0);
    }
    expect(await sites(owner)).toHaveLength(1);
  });

  it("support staff see the company list and account facts; the data steward does not", async () => {
    const list = await call(
      agent,
      (tx) => tx`SELECT * FROM public.staff_list_organizations('Поддръжка')`,
    );
    expect(list.map((r) => r.legal_name)).toContain("Поддръжка ООД");
    await call(readonly, (tx) => tx`SELECT * FROM public.staff_list_organizations(NULL)`);
    await expect(
      call(steward, (tx) => tx`SELECT * FROM public.staff_list_organizations(NULL)`),
    ).rejects.toThrow(/not_allowed/);
    await expect(
      call(owner, (tx) => tx`SELECT * FROM public.staff_list_organizations(NULL)`),
    ).rejects.toThrow(/not_allowed/);
    const [o] = await call(agent, (tx) => tx`SELECT public.staff_org_overview(${org}) AS o`);
    const view = o!.o as { members: { role: string }[]; org: { legalName: string } };
    expect(view.org.legalName).toBe("Поддръжка ООД");
    expect(view.members.map((m) => m.role).sort()).toEqual(["owner", "viewer"]);
    const logged = await sql`SELECT 1 FROM public.staff_audit_log
      WHERE actor_id = ${agent} AND action = 'org.viewed' AND organization_id = ${org}`;
    expect(logged).toHaveLength(1);
    // read-only support can't write notes; agents can
    await expect(
      call(readonly, (tx) => tx`SELECT public.staff_add_note(${org}, 'Обадих се')`),
    ).rejects.toThrow(/not_allowed/);
    await call(agent, (tx) => tx`SELECT public.staff_add_note(${org}, 'Обадих се на собственика')`);
    expect(await call(owner, (tx) => tx`SELECT * FROM public.staff_notes`)).toHaveLength(0);
  });

  it("support access needs the customer's consent, is read-only and ends", async () => {
    await expect(requestAccess(agent, "кратко")).rejects.toThrow(/reason_required/);
    await expect(requestAccess(readonly)).rejects.toThrow(/not_allowed/);
    const id = await requestAccess(agent);
    await expect(requestAccess(agent)).rejects.toThrow(/access_open/);
    expect(await notes(owner)).toContain("support_access_requested");
    expect(await sites(agent)).toHaveLength(0);
    await expect(
      call(viewer, (tx) => tx`SELECT public.decide_support_access(${id}, true, 30)`),
    ).rejects.toThrow(/not_allowed/);
    await expect(
      call(owner, (tx) => tx`SELECT public.decide_support_access(${id}, true, 45)`),
    ).rejects.toThrow(/invalid_action/);
    await call(owner, (tx) => tx`SELECT public.decide_support_access(${id}, true, 30)`);
    // reads like a viewer, never writes
    expect(await sites(agent)).toHaveLength(1);
    await expect(addSite(agent)).rejects.toThrow(/row-level security/);
    // another staff member does not get in
    expect(await sites(pAdmin)).toHaveLength(0);
    // the owner ends it early
    await call(owner, (tx) => tx`SELECT public.end_support_access(${id})`);
    expect(await sites(agent)).toHaveLength(0);
    // expiry closes it too
    const id2 = await requestAccess(agent);
    await call(owner, (tx) => tx`SELECT public.decide_support_access(${id2}, true, 15)`);
    expect(await sites(agent)).toHaveLength(1);
    await sql`UPDATE public.support_access SET expires_at = now() - interval '1 minute' WHERE id = ${id2}`;
    expect(await sites(agent)).toHaveLength(0);
    // declined
    const id3 = await requestAccess(agent);
    await call(owner, (tx) => tx`SELECT public.decide_support_access(${id3}, false)`);
    expect(await sites(agent)).toHaveLength(0);
    await expect(
      call(owner, (tx) => tx`SELECT public.decide_support_access(${id3}, true, 15)`),
    ).rejects.toThrow(/access_closed/);
    expect(await tenantLog()).toEqual(
      expect.arrayContaining([
        "support.requested",
        "support.granted",
        "support.ended",
        "support.declined",
      ]),
    );
    const seen = await call(owner, (tx) => tx`SELECT * FROM public.org_support_access(${org})`);
    expect(seen.map((r) => r.status)).toEqual(["declined", "ended", "ended"]);
    await expect(
      call(viewer, (tx) => tx`SELECT * FROM public.org_support_access(${org})`),
    ).rejects.toThrow(/not_allowed/);
  });

  it("break-glass needs a second platform owner or admin and tells the company's owners", async () => {
    await expect(
      call(agent, (tx) => tx`SELECT public.staff_request_break_glass(${org}, ${REASON})`),
    ).rejects.toThrow(/not_allowed/);
    const [r] = await call(
      pAdmin,
      (tx) => tx`SELECT public.staff_request_break_glass(${org}, ${REASON}) AS id`,
    );
    const id = r!.id as string;
    await expect(
      call(pAdmin, (tx) => tx`SELECT public.staff_approve_break_glass(${id})`),
    ).rejects.toThrow(/approval_own_request/);
    await expect(
      call(agent, (tx) => tx`SELECT public.staff_approve_break_glass(${id})`),
    ).rejects.toThrow(/not_allowed/);
    expect(await sites(pAdmin)).toHaveLength(0);
    await call(pOwner, (tx) => tx`SELECT public.staff_approve_break_glass(${id})`);
    expect(await sites(pAdmin)).toHaveLength(1);
    expect(await notes(owner)).toContain("break_glass_opened");
    expect(await notes(viewer)).not.toContain("break_glass_opened");
    expect(await tenantLog()).toContain("support.break_glass");
    const [{ hours }] =
      (await sql`SELECT round(extract(epoch FROM expires_at - now()) / 3600) AS hours
      FROM public.support_access WHERE id = ${id}`) as unknown as [{ hours: string }];
    expect(Number(hours)).toBe(24);
    await call(pAdmin, (tx) => tx`SELECT public.end_support_access(${id})`);
  });

  it("a suspended company is read-only for its members", async () => {
    await expect(
      call(agent, (tx) => tx`SELECT public.staff_set_suspension(${org}, true, ${REASON})`),
    ).rejects.toThrow(/not_allowed/);
    await expect(
      call(pAdmin, (tx) => tx`SELECT public.staff_set_suspension(${org}, true, 'няма')`),
    ).rejects.toThrow(/reason_required/);
    await call(pAdmin, (tx) => tx`SELECT public.staff_set_suspension(${org}, true, ${REASON})`);
    expect(await sites(owner)).toHaveLength(1);
    await expect(addSite(owner)).rejects.toThrow(/row-level security/);
    // still reads the owner-only change log while suspended
    const auditRows = await call(
      owner,
      (tx) => tx`SELECT action FROM public.audit_log WHERE organization_id = ${org}`,
    );
    expect(auditRows.map((r) => r.action)).toContain("org.suspended");
    // the owner can still decide about support access while suspended
    const id = await requestAccess(agent);
    await call(owner, (tx) => tx`SELECT public.decide_support_access(${id}, false)`);
    await call(pAdmin, (tx) => tx`SELECT public.staff_set_suspension(${org}, false)`);
    await addSite(owner);
    expect(await tenantLog()).toEqual(expect.arrayContaining(["org.suspended", "org.restored"]));
  });

  it("platform owners manage staff roles; the last owner stays", async () => {
    const newcomer = await createUser(sql, "nov.agent@example.com");
    await expect(
      call(
        pAdmin,
        (tx) => tx`SELECT public.staff_set_role('nov.agent@example.com', 'support_agent')`,
      ),
    ).rejects.toThrow(/not_allowed/);
    await call(
      pOwner,
      (tx) => tx`SELECT public.staff_set_role('NOV.AGENT@example.com', 'support_agent')`,
    );
    expect(
      (await sql`SELECT role FROM public.platform_staff WHERE user_id = ${newcomer}`)[0]!.role,
    ).toBe("support_agent");
    await expect(
      call(pOwner, (tx) => tx`SELECT public.staff_set_role('nobody@example.com', 'support_agent')`),
    ).rejects.toThrow(/user_not_found/);
    await expect(call(pOwner, (tx) => tx`SELECT public.staff_remove(${pOwner})`)).rejects.toThrow(
      /last_platform_owner/,
    );
    // an agent sees only their own staff row; the log is for platform owners and admins
    expect(await call(agent, (tx) => tx`SELECT user_id FROM public.platform_staff`)).toHaveLength(
      1,
    );
    expect(await call(agent, (tx) => tx`SELECT id FROM public.staff_audit_log`)).toHaveLength(0);
    expect(
      (await call(pAdmin, (tx) => tx`SELECT id FROM public.staff_audit_log`)).length,
    ).toBeGreaterThan(5);
    const entries = await call(pAdmin, (tx) => tx`SELECT * FROM public.staff_log_entries(500)`);
    expect(entries.find((e) => e.action === "staff.role_set")?.details).toMatchObject({
      person: "nov.agent@example.com",
    });
    expect(entries.find((e) => e.action === "org.viewed")?.organization).toBe("Поддръжка ООД");
    await expect(
      call(agent, (tx) => tx`SELECT * FROM public.staff_log_entries(10)`),
    ).rejects.toThrow(/not_allowed/);
    // removal ends open access
    const id = await requestAccess(newcomer);
    await call(pOwner, (tx) => tx`SELECT public.staff_remove(${newcomer})`);
    expect((await sql`SELECT status FROM public.support_access WHERE id = ${id}`)[0]!.status).toBe(
      "ended",
    );
    await expect(sql`DELETE FROM public.staff_audit_log`).rejects.toThrow(/append_only/);
  });
});
