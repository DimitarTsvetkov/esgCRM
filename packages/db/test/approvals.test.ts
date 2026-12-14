// Approver role and report approval (step 2.9): a second person signs off before issuing.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const HASH = "c".repeat(64);

describe.skipIf(!TEST_DATABASE_URL)("report approval", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let approver: string;
  let operator: string;
  let viewer: string;
  let org: string;
  let n = 0;

  const code = () => `APPR-0000-${String((n += 1)).padStart(4, "0")}`.replace("APPR", "A9PR");
  const content = (extra: object = {}) => ({
    kind: "vsme_basic",
    company: { legalName: "Одобри ООД", eik: "131468980" },
    period: { from: "2025-01-01", to: "2025-12-31" },
    datapoints: [{ code: "B1.option", state: "complete", value: "basic" }],
    totals: null,
    ...extra,
  });
  const report = (version: number, body: object = content()) => ({
    organization_id: org,
    kind: "vsme_basic",
    run_id: null,
    period_from: "2025-01-01",
    period_to: "2025-12-31",
    locale: "bg",
    version,
    snapshot: { ...body, issue: { version } },
    snapshot_hash: HASH,
    verify_code: code(),
    issued_at: new Date().toISOString(),
    valid_until: "2027-12-13",
  });
  const issue = (userId: string, r: object) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.issue_report(${JSON.stringify(r)}::jsonb) AS id`;
      return row!.id as string;
    });
  const ask = (userId: string, body: object = content(), note: string | null = null) =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.request_report_approval(${org}, 'vsme_basic', '2025-01-01',
        ${JSON.stringify(body)}::jsonb, ${note}) AS id`;
      return row!.id as string;
    });
  const decide = (userId: string, id: string, approve: boolean, note: string | null = null) =>
    asUser(
      sql,
      userId,
      (tx) => tx`SELECT public.decide_report_approval(${id}, ${approve}, ${note})`,
    );
  const statusOf = async (id: string) =>
    (await sql`SELECT status FROM public.report_approvals WHERE id = ${id}`)[0]!.status as string;
  const kindsFor = async (userId: string) =>
    (
      await sql`SELECT kind FROM public.notifications WHERE user_id = ${userId} ORDER BY created_at`
    ).map((r) => r.kind as string);

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    approver = await createUser(sql);
    operator = await createUser(sql);
    viewer = await createUser(sql);
    org = await asUser(sql, owner, async (tx) => {
      const [row] = await tx`SELECT public.create_organization('Одобри ООД', 'sme') AS id`;
      return row!.id as string;
    });
    await sql`UPDATE public.organizations SET eik = '131468980' WHERE id = ${org}`;
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${org}, ${approver}, 'approver'), (${org}, ${operator}, 'operator'), (${org}, ${viewer}, 'viewer')`;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("approvers work in the data like operators and may issue; operators may not", async () => {
    await asUser(
      sql,
      approver,
      (tx) => tx`INSERT INTO public.plan_actions (organization_id, title, created_by, updated_by)
        VALUES (${org}, 'LED', ${approver}, ${approver})`,
    );
    await issue(approver, report(1));
    await expect(issue(operator, report(2))).rejects.toThrow(/not_allowed/);
  });

  it("owners and admins switch approval on; then issuing needs an approved request", async () => {
    await expect(
      asUser(
        sql,
        operator,
        (tx) => tx`UPDATE public.organizations SET require_approval = true WHERE id = ${org}`,
      ),
    ).resolves.toHaveLength(0);
    await asUser(
      sql,
      owner,
      (tx) => tx`UPDATE public.organizations SET require_approval = true WHERE id = ${org}`,
    );
    await expect(issue(owner, report(2))).rejects.toThrow(/approval_required/);
    const log = await sql`SELECT actor_id, details FROM public.audit_log
      WHERE organization_id = ${org} AND action = 'org.approval_changed'`;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actor_id: owner, details: { to: true } });
  });

  it("a second person approves the exact content; changed content is refused", async () => {
    const id = await ask(operator, content(), "Моля, прегледайте B3");
    expect(await kindsFor(approver)).toContain("approval_requested");
    expect(await kindsFor(owner)).toContain("approval_requested");
    expect(await kindsFor(operator)).not.toContain("approval_requested");
    // the asker can't approve, a viewer or operator can't either
    await expect(decide(operator, id, true)).rejects.toThrow(/not_allowed/);
    await expect(decide(viewer, id, true)).rejects.toThrow(/not_allowed/);
    // still pending: issuing waits
    await expect(issue(owner, report(2))).rejects.toThrow(/approval_required/);
    await decide(approver, id, true);
    expect(await kindsFor(operator)).toContain("approval_decided");
    await expect(decide(owner, id, true)).rejects.toThrow(/approval_closed/);
    // different content than approved
    await expect(issue(owner, report(2, content({ datapoints: [] })))).rejects.toThrow(
      /approval_required/,
    );
    const reportId = await issue(owner, report(2));
    expect(await statusOf(id)).toBe("used");
    const [row] = await sql`SELECT report_id FROM public.report_approvals WHERE id = ${id}`;
    expect(row!.report_id).toBe(reportId);
    // an approval is used once
    await expect(issue(owner, report(3))).rejects.toThrow(/approval_required/);
  });

  it("nobody approves their own request; sending back needs a reason", async () => {
    const own = await ask(owner);
    await expect(decide(owner, own, true)).rejects.toThrow(/approval_own_request/);
    await expect(decide(approver, own, false)).rejects.toThrow(/reason_required/);
    await decide(approver, own, false, "Липсват данни за водата");
    expect(await statusOf(own)).toBe("rejected");
    await expect(issue(owner, report(3))).rejects.toThrow(/approval_required/);
  });

  it("a new request replaces the old one; requests must be clean content", async () => {
    const first = await ask(operator);
    const second = await ask(operator);
    expect(await statusOf(first)).toBe("withdrawn");
    expect(await statusOf(second)).toBe("pending");
    await expect(ask(operator, { ...content(), issue: { version: 9 } })).rejects.toThrow(
      /invalid_action/,
    );
    await expect(ask(viewer)).rejects.toThrow(/not_allowed/);
    await asUser(sql, operator, (tx) => tx`SELECT public.withdraw_report_approval(${second})`);
    expect(await statusOf(second)).toBe("withdrawn");
  });

  it("members see their company's requests, nobody writes them directly", async () => {
    const seen = await asUser(sql, viewer, (tx) => tx`SELECT id FROM public.report_approvals`);
    expect(seen.length).toBeGreaterThan(0);
    const stranger = await createUser(sql);
    expect(
      await asUser(sql, stranger, (tx) => tx`SELECT id FROM public.report_approvals`),
    ).toHaveLength(0);
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`UPDATE public.report_approvals SET status = 'approved' WHERE organization_id = ${org}`,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
