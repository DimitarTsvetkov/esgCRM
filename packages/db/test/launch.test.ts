// Launch readiness (step 2.11): legal acceptance records and feedback.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

describe.skipIf(!TEST_DATABASE_URL)("launch readiness", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let viewer: string;
  let agent: string;
  let org: string;

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    viewer = await createUser(sql);
    agent = await createUser(sql);
    await sql`INSERT INTO public.platform_staff (user_id, role) VALUES (${agent}, 'support_agent')`;
    org = await asUser(sql, owner, async (tx) => {
      const [row] = await tx`SELECT public.create_organization('Правна ООД', 'sme') AS id`;
      return row!.id as string;
    });
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${org}, ${viewer}, 'viewer')`;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("records the terms and privacy versions from the sign-up form", async () => {
    const id = "6b0a8a8e-1c55-4a49-9a51-6f1f2ad3d001";
    await sql`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (${id}, 'nov@example.com',
      ${JSON.stringify({ full_name: "Нов", terms_version: "2026-12-draft", privacy_version: "2026-12-draft" })}::jsonb)`;
    const rows =
      await sql`SELECT document, version FROM public.legal_acceptances WHERE user_id = ${id} ORDER BY document`;
    expect(rows.map((r) => `${r.document}@${r.version}`).sort()).toEqual([
      "privacy@2026-12-draft",
      "terms@2026-12-draft",
    ]);
    // a malformed version is ignored
    const other = "6b0a8a8e-1c55-4a49-9a51-6f1f2ad3d002";
    await sql`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (${other}, 'x@example.com',
      ${JSON.stringify({ terms_version: "'; drop" })}::jsonb)`;
    expect(await sql`SELECT 1 FROM public.legal_acceptances WHERE user_id = ${other}`).toHaveLength(
      0,
    );
  });

  it("lets owners accept the DPA for their company, not viewers", async () => {
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`SELECT public.accept_legal('{dpa,terms}', '{2026-12-draft,2026-12-draft}', ${org})`,
    );
    await expect(
      asUser(
        sql,
        viewer,
        (tx) => tx`SELECT public.accept_legal('{dpa}', '{2026-12-draft}', ${org})`,
      ),
    ).rejects.toThrow(/not_allowed/);
    await expect(
      asUser(sql, owner, (tx) => tx`SELECT public.accept_legal('{dpa}', '{2026-12-draft}', NULL)`),
    ).rejects.toThrow(/not_allowed/);
    await asUser(
      sql,
      viewer,
      (tx) => tx`SELECT public.accept_legal('{terms}', '{2026-12-draft}', NULL)`,
    );
    // the viewer sees only their own records; the owner also sees the company's DPA
    const seen = await asUser(
      sql,
      viewer,
      (tx) => tx`SELECT document FROM public.legal_acceptances`,
    );
    expect(seen.map((r) => r.document)).toEqual(["terms"]);
    await expect(
      asUser(
        sql,
        owner,
        (tx) => tx`UPDATE public.legal_acceptances SET version = 'x' RETURNING id`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`DELETE FROM public.legal_acceptances`).rejects.toThrow(/append_only/);
  });

  it("takes feedback from members and shows it to support", async () => {
    await asUser(
      sql,
      viewer,
      (tx) => tx`INSERT INTO public.feedback (organization_id, user_id, kind, message, page, rating)
        VALUES (${org}, ${viewer}, 'idea', 'Добавете графика по обекти', '/bg/dashboard', 4)`,
    );
    await expect(
      asUser(
        sql,
        agent,
        (tx) => tx`INSERT INTO public.feedback (organization_id, user_id, kind, message)
          VALUES (${org}, ${agent}, 'idea', 'чуждо')`,
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(
        sql,
        viewer,
        (tx) =>
          tx`INSERT INTO public.feedback (user_id, kind, message) VALUES (${owner}, 'idea', 'от чуждо име')`,
      ),
    ).rejects.toThrow(/row-level security/);
    expect(await asUser(sql, owner, (tx) => tx`SELECT id FROM public.feedback`)).toHaveLength(0);
    const seen = await asUser(sql, agent, (tx) => tx`SELECT id FROM public.feedback`);
    expect(seen).toHaveLength(1);
    await asUser(sql, agent, (tx) => tx`UPDATE public.feedback SET handled_at = now()`);
    expect((await sql`SELECT handled_at FROM public.feedback`)[0]!.handled_at).not.toBeNull();

    // The staff list shows who sent it; marking it is logged.
    const all = await asUser(sql, agent, (tx) => tx`SELECT * FROM public.staff_feedback(false)`);
    expect(all).toHaveLength(1);
    expect(all[0]!.organization).toBeTruthy();
    expect(all[0]!.email).toBeTruthy();
    expect(
      await asUser(sql, agent, (tx) => tx`SELECT * FROM public.staff_feedback(true)`),
    ).toHaveLength(0);
    const id = all[0]!.id as string;
    await asUser(sql, agent, (tx) => tx`SELECT public.staff_set_feedback_handled(${id}, false)`);
    expect(
      await asUser(sql, agent, (tx) => tx`SELECT * FROM public.staff_feedback(true)`),
    ).toHaveLength(1);
    const log = await sql`SELECT action FROM public.staff_audit_log WHERE action LIKE 'feedback.%'`;
    expect(log.map((r) => r.action)).toEqual(["feedback.reopened"]);
    await expect(
      asUser(sql, viewer, (tx) => tx`SELECT * FROM public.staff_feedback(false)`),
    ).rejects.toThrow(/not_allowed/);
  });
});
