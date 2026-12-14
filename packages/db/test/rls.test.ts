// Cross-tenant tests: org A must never read or write org B's data without an access grant.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("row-level security: tenancy", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let alice: string; // owner of org A
  let bob: string; // owner of org B
  let orgA: string;
  let orgB: string;

  const createOrg = (userId: string, name: string, type = "sme") =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.create_organization(${name}, ${type}::public.organization_type) AS id`;
      return row!.id as string;
    });

  const visibleOrgIds = (userId: string | null) =>
    asUser(sql, userId, async (tx) => {
      const rows = await tx`SELECT id FROM public.organizations ORDER BY legal_name`;
      return rows.map((r) => r.id as string);
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    alice = await createUser(sql);
    bob = await createUser(sql);
    orgA = await createOrg(alice, "A Logistics OOD");
    orgB = await createOrg(bob, "B Manufacturing AD", "partner");
  });

  afterAll(async () => {
    await teardown?.();
  });

  describe("organizations", () => {
    it("lets each user see only their own organisation", async () => {
      expect(await visibleOrgIds(alice)).toEqual([orgA]);
      expect(await visibleOrgIds(bob)).toEqual([orgB]);
    });

    it("shows nothing to signed-out visitors", async () => {
      expect(await visibleOrgIds(null)).toEqual([]);
    });

    it("makes the creator the owner", async () => {
      const rows = await asUser(
        sql,
        alice,
        (tx) =>
          tx`SELECT role FROM public.memberships WHERE organization_id = ${orgA} AND user_id = ${alice}`,
      );
      expect(rows.map((r) => r.role)).toEqual(["owner"]);
    });

    it("does not let a user update another organisation", async () => {
      const result = await asUser(
        sql,
        alice,
        (tx) => tx`UPDATE public.organizations SET legal_name = 'hacked' WHERE id = ${orgB}`,
      );
      expect(result.count).toBe(0);
      const [row] = await sql`SELECT legal_name FROM public.organizations WHERE id = ${orgB}`;
      expect(row!.legal_name).toBe("B Manufacturing AD");
    });

    it("blocks direct inserts, so organisations only come from create_organization", async () => {
      await expect(
        asUser(
          sql,
          alice,
          (tx) => tx`INSERT INTO public.organizations (legal_name) VALUES ('Sneaky')`,
        ),
      ).rejects.toThrow(RLS_ERROR);
    });

    it("does not let signed-out visitors create organisations", async () => {
      await expect(
        asUser(sql, null, (tx) => tx`SELECT public.create_organization('Anon Ltd')`),
      ).rejects.toThrow(/permission denied/);
    });

    it("does not let users self-create a platform organisation", async () => {
      await expect(createOrg(alice, "Fake Admin", "platform")).rejects.toThrow(/platform/);
    });
  });

  describe("memberships", () => {
    it("hides another organisation's members", async () => {
      const rows = await asUser(
        sql,
        alice,
        (tx) => tx`SELECT id FROM public.memberships WHERE organization_id = ${orgB}`,
      );
      expect(rows).toHaveLength(0);
    });

    it("does not let a user add themselves to another organisation", async () => {
      await expect(
        asUser(
          sql,
          alice,
          (tx) =>
            tx`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgB}, ${alice}, 'viewer')`,
        ),
      ).rejects.toThrow(RLS_ERROR);
    });

    it("keeps at least one owner in every organisation", async () => {
      await expect(
        asUser(
          sql,
          alice,
          (tx) =>
            tx`DELETE FROM public.memberships WHERE organization_id = ${orgA} AND user_id = ${alice}`,
        ),
      ).rejects.toThrow(/at least one active owner/);
    });

    it("lets owners add members, but admins cannot promote anyone to owner", async () => {
      const carol = await createUser(sql);
      await asUser(
        sql,
        alice,
        (tx) =>
          tx`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${carol}, 'admin')`,
      );
      const result = await asUser(
        sql,
        carol,
        (tx) =>
          tx`UPDATE public.memberships SET role = 'owner' WHERE organization_id = ${orgA} AND user_id = ${carol}`,
      ).catch((e: Error) => e);
      expect(result).toBeInstanceOf(Error);
      expect((result as Error).message).toMatch(RLS_ERROR);
    });

    it("does not let viewers edit the organisation", async () => {
      const dave = await createUser(sql);
      await asUser(
        sql,
        alice,
        (tx) =>
          tx`INSERT INTO public.memberships (organization_id, user_id, role) VALUES (${orgA}, ${dave}, 'viewer')`,
      );
      const result = await asUser(
        sql,
        dave,
        (tx) => tx`UPDATE public.organizations SET legal_name = 'Renamed' WHERE id = ${orgA}`,
      );
      expect(result.count).toBe(0);
      expect(await visibleOrgIds(dave)).toEqual([orgA]);
    });
  });

  describe("profiles", () => {
    it("hides profiles of users in other organisations (profiles are created on sign-up)", async () => {
      await asUser(
        sql,
        alice,
        (tx) => tx`UPDATE public.profiles SET full_name = 'Alice' WHERE id = ${alice}`,
      );
      await asUser(
        sql,
        bob,
        (tx) => tx`UPDATE public.profiles SET full_name = 'Bob' WHERE id = ${bob}`,
      );
      const rows = await asUser(sql, alice, (tx) => tx`SELECT id FROM public.profiles`);
      const ids = rows.map((r) => r.id);
      expect(ids).toContain(alice);
      expect(ids).not.toContain(bob);
    });

    it("does not let a user create a profile for someone else", async () => {
      const eve = await createUser(sql);
      await expect(
        asUser(sql, alice, (tx) => tx`INSERT INTO public.profiles (id) VALUES (${eve})`),
      ).rejects.toThrow(RLS_ERROR);
    });
  });

  describe("access grants", () => {
    it("does not let a user grant themselves access to another organisation", async () => {
      await expect(
        asUser(
          sql,
          alice,
          (tx) =>
            tx`INSERT INTO public.access_grants (grantor_org_id, grantee_org_id, scope, granted_by)
               VALUES (${orgB}, ${orgA}, 'full', ${alice})`,
        ),
      ).rejects.toThrow(RLS_ERROR);
    });

    it("gives access only while the grant is active, and removes it on revoke", async () => {
      // Org A (an SME) grants org B (its accounting firm) access.
      const [grant] = await asUser(
        sql,
        alice,
        (tx) =>
          tx`INSERT INTO public.access_grants (grantor_org_id, grantee_org_id, scope, granted_by)
             VALUES (${orgA}, ${orgB}, 'reports_only', ${alice}) RETURNING id`,
      );
      expect((await visibleOrgIds(bob)).sort()).toEqual([orgA, orgB].sort());

      // The grantee cannot revoke or widen the grant.
      const widen = await asUser(
        sql,
        bob,
        (tx) => tx`UPDATE public.access_grants SET scope = 'full' WHERE id = ${grant!.id}`,
      );
      expect(widen.count).toBe(0);

      await asUser(
        sql,
        alice,
        (tx) => tx`UPDATE public.access_grants SET revoked_at = now() WHERE id = ${grant!.id}`,
      );
      expect(await visibleOrgIds(bob)).toEqual([orgB]);
    });

    it("ignores expired grants", async () => {
      await asUser(
        sql,
        alice,
        (tx) =>
          tx`INSERT INTO public.access_grants (grantor_org_id, grantee_org_id, scope, granted_by, expires_at)
             VALUES (${orgA}, ${orgB}, 'full', ${alice}, now() - interval '1 day')`,
      );
      expect(await visibleOrgIds(bob)).toEqual([orgB]);
    });

    it("never lets grants be deleted, so the history is kept", async () => {
      const result = await asUser(sql, alice, (tx) => tx`DELETE FROM public.access_grants`);
      expect(result.count).toBe(0);
    });
  });
});
