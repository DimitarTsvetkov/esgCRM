// Roles (step 1.10): the operator role, section assignments for contributors and the audit log.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("roles, sections and audit log", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let operator: string;
  let contributor: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let contributorMembership: string;
  let importA: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const newImport = (userId: string, org: string, hash: string) =>
    asUser(sql, userId, async (tx) => {
      const [r] = await tx`
        INSERT INTO public.imports (organization_id, file_name, file_hash, file_size, format, status, rows_total, created_by)
        VALUES (${org}, 'statement.csv', ${hash}, 1200, 'csv', 'completed', 3, ${userId})
        RETURNING id`;
      return r!.id as string;
    });
  const addRule = (userId: string, org: string, counterparty: string) =>
    asUser(
      sql,
      userId,
      (
        tx,
      ) => tx`INSERT INTO public.categorization_rules (organization_id, counterparty_norm, category_code, created_by)
                 VALUES (${org}, ${counterparty}, 'fuel.diesel', ${userId}) RETURNING id`,
    );
  const assign = (userId: string, membership: string, org: string, section: string) =>
    asUser(
      sql,
      userId,
      (
        tx,
      ) => tx`INSERT INTO public.section_assignments (organization_id, membership_id, section, assigned_by)
                 VALUES (${org}, ${membership}, ${section}::public.work_section, ${userId}) RETURNING id`,
    );
  const auditActions = async (org: string) =>
    (
      await sql`SELECT action FROM public.audit_log WHERE organization_id = ${org} ORDER BY created_at, id`
    ).map((r) => r.action as string);

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    operator = await createUser(sql);
    contributor = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    const rows = await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${orgA}, ${operator}, 'operator'), (${orgA}, ${contributor}, 'contributor')
      RETURNING id, user_id`;
    contributorMembership = rows.find((r) => r.user_id === contributor)!.id as string;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("operators work in every section without assignments", async () => {
    importA = await newImport(operator, orgA, "a".repeat(64));
    expect(importA).toBeTruthy();
    await expect(addRule(operator, orgA, "shell bulgaria")).resolves.toHaveLength(1);
  });

  it("operators cannot manage members or assign sections", async () => {
    await expect(assign(operator, contributorMembership, orgA, "bank_files")).rejects.toThrow(
      RLS_ERROR,
    );
    const changed = await asUser(
      sql,
      operator,
      (tx) =>
        tx`UPDATE public.memberships SET role = 'viewer' WHERE id = ${contributorMembership} RETURNING id`,
    );
    expect(changed).toHaveLength(0);
  });

  it("a contributor without sections cannot change data", async () => {
    await expect(newImport(contributor, orgA, "b".repeat(64))).rejects.toThrow(RLS_ERROR);
    await expect(addRule(contributor, orgA, "omv")).rejects.toThrow(RLS_ERROR);
  });

  it("a contributor works only in the sections assigned to them", async () => {
    await assign(owner, contributorMembership, orgA, "categories");
    await expect(addRule(contributor, orgA, "omv")).resolves.toHaveLength(1);
    await expect(newImport(contributor, orgA, "c".repeat(64))).rejects.toThrow(RLS_ERROR);

    const seen = await asUser(
      sql,
      contributor,
      (tx) => tx`SELECT section FROM public.section_assignments`,
    );
    expect(seen.map((r) => r.section)).toEqual(["categories"]);
  });

  it("removing an assignment takes the section away again", async () => {
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`DELETE FROM public.section_assignments WHERE membership_id = ${contributorMembership} AND section = 'categories'`,
    );
    await expect(addRule(contributor, orgA, "lukoil")).rejects.toThrow(RLS_ERROR);
  });

  it("a contributor with bank files gets automatic categories, but cannot decide them", async () => {
    await assign(owner, contributorMembership, orgA, "bank_files");
    const [t] = await asUser(
      sql,
      contributor,
      (
        tx,
      ) => tx`INSERT INTO public.transactions (organization_id, import_id, booked_at, amount, currency, amount_eur, direction, description, dedupe_hash)
                 VALUES (${orgA}, ${importA}, '2026-03-31', '80.00', 'EUR', '80.00', 'out', 'OMV fuel', 'roles-h1')
                 RETURNING id`,
    );
    const apply = (source: string) =>
      asUser(
        sql,
        contributor,
        (tx) =>
          tx`SELECT public.apply_categorizations(${JSON.stringify([
            { transaction_id: t!.id, category_code: "fuel.diesel", source, status: "auto" },
          ])}::jsonb) AS n`,
      );
    await expect(apply("rule_global")).resolves.toEqual([{ n: 1 }]);
    await expect(apply("user")).rejects.toThrow(RLS_ERROR);
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`DELETE FROM public.section_assignments WHERE membership_id = ${contributorMembership}`,
    );
  });

  it("nobody can assign sections in another company, or pretend to be the assigner", async () => {
    await expect(assign(stranger, contributorMembership, orgA, "quantities")).rejects.toThrow(
      RLS_ERROR,
    );
    // Owner of B cannot attach A's membership to B either.
    await expect(assign(stranger, contributorMembership, orgB, "quantities")).rejects.toThrow(
      RLS_ERROR,
    );
    await expect(
      asUser(
        sql,
        owner,
        (
          tx,
        ) => tx`INSERT INTO public.section_assignments (organization_id, membership_id, section, assigned_by)
                   VALUES (${orgA}, ${contributorMembership}, 'quantities', ${operator})`,
      ),
    ).rejects.toThrow(RLS_ERROR);
  });

  it("records role changes, invitations, assignments and grants in the audit log", async () => {
    await asUser(
      sql,
      owner,
      (tx) => tx`UPDATE public.memberships SET role = 'viewer' WHERE id = ${contributorMembership}`,
    );
    await asUser(
      sql,
      owner,
      (tx) =>
        tx`SELECT public.create_invitation(${orgA}, 'new.person@example.com', 'operator'::public.membership_role)`,
    );
    await asUser(
      sql,
      owner,
      (
        tx,
      ) => tx`INSERT INTO public.access_grants (grantor_org_id, grantee_org_id, scope, granted_by)
                 VALUES (${orgA}, ${orgB}, 'reports_only', ${owner})`,
    );
    const actions = await auditActions(orgA);
    expect(actions).toEqual(
      expect.arrayContaining([
        "member.added",
        "section.assigned",
        "section.unassigned",
        "member.role_changed",
        "invitation.created",
        "grant.created",
      ]),
    );
    // The grantee sees the grant in its own log too.
    expect(await auditActions(orgB)).toContain("grant.created");

    const [roleChange] = await sql`
      SELECT actor_id, target_user_id, details FROM public.audit_log
      WHERE organization_id = ${orgA} AND action = 'member.role_changed'`;
    expect(roleChange!.actor_id).toBe(owner);
    expect(roleChange!.target_user_id).toBe(contributor);
    expect(roleChange!.details).toMatchObject({ from: "contributor", to: "viewer" });
  });

  it("only owners and admins can read the audit log", async () => {
    const asOwner = await asUser(sql, owner, (tx) => tx`SELECT id FROM public.audit_log`);
    expect(asOwner.length).toBeGreaterThan(0);
    const asOperator = await asUser(sql, operator, (tx) => tx`SELECT id FROM public.audit_log`);
    expect(asOperator).toHaveLength(0);
    const asStranger = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.audit_log WHERE organization_id = ${orgA}`,
    );
    expect(asStranger).toHaveLength(0);
  });

  it("the audit log cannot be changed or deleted, even by the database owner", async () => {
    await expect(
      sql`UPDATE public.audit_log SET action = 'member.added' WHERE organization_id = ${orgA}`,
    ).rejects.toThrow(/append-only|audit/);
    await expect(sql`DELETE FROM public.audit_log WHERE organization_id = ${orgA}`).rejects.toThrow(
      /append-only|audit/,
    );
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`INSERT INTO public.audit_log (organization_id, action) VALUES (${orgA}, 'member.added')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
  });
});
