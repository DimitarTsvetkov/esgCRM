// Invitations: only owners and admins invite, only the invited email can accept, tokens are single-use.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

describe.skipIf(!TEST_DATABASE_URL)("invitations", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let outsider: string;
  let org: string;
  let otherOrg: string;

  const invite = (userId: string, orgId: string, email: string, role = "contributor") =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.create_invitation(${orgId}, ${email}, ${role}::public.membership_role) AS token`;
      return row!.token as string;
    });
  const accept = (userId: string, token: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.accept_invitation(${token}) AS org`;
      return row!.org as string;
    });

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql, "owner@example.com");
    outsider = await createUser(sql, "outsider@example.com");
    org = await asUser(sql, owner, async (tx) => {
      const [r] = await tx`SELECT public.create_organization('Invite Test OOD', 'partner') AS id`;
      return r!.id as string;
    });
    otherOrg = await asUser(sql, outsider, async (tx) => {
      const [r] = await tx`SELECT public.create_organization('Other OOD') AS id`;
      return r!.id as string;
    });
  });
  afterAll(async () => teardown?.());

  it("creates a profile automatically for every new user", async () => {
    const [u] = await sql`
      INSERT INTO auth.users (id, email, raw_user_meta_data)
      VALUES (gen_random_uuid(), 'new@example.com', '{"full_name":"Нов Потребител","locale":"en"}')
      RETURNING id`;
    const [p] = await sql`SELECT full_name, locale FROM public.profiles WHERE id = ${u!.id}`;
    expect(p).toEqual({ full_name: "Нов Потребител", locale: "en" });
  });

  it("lets the invited person join with the invited role", async () => {
    const token = await invite(owner, org, "  New.Person@Example.com ");
    const joiner = await createUser(sql, "new.person@example.com");

    const preview = await asUser(
      sql,
      null,
      (tx) => tx`SELECT * FROM public.get_invitation(${token})`,
    );
    expect(preview[0]).toMatchObject({ organization_name: "Invite Test OOD", status: "pending" });

    expect(await accept(joiner, token)).toBe(org);
    const [m] =
      await sql`SELECT role FROM public.memberships WHERE organization_id = ${org} AND user_id = ${joiner}`;
    expect(m!.role).toBe("contributor");
  });

  it("does not let a token be used twice", async () => {
    const token = await invite(owner, org, "twice@example.com");
    const u = await createUser(sql, "twice@example.com");
    await accept(u, token);
    await expect(accept(u, token)).rejects.toThrow(/invitation_already_used/);
  });

  it("only accepts the invitation for the invited email", async () => {
    const token = await invite(owner, org, "right@example.com");
    const wrong = await createUser(sql, "wrong@example.com");
    await expect(accept(wrong, token)).rejects.toThrow(/invitation_email_mismatch/);
  });

  it("rejects unknown, revoked and expired tokens", async () => {
    const u = await createUser(sql, "late@example.com");
    await expect(accept(u, "not-a-real-token")).rejects.toThrow(/invitation_not_found/);

    const revoked = await invite(owner, org, "late@example.com");
    await invite(owner, org, "late@example.com"); // a new invite revokes the earlier one
    await expect(accept(u, revoked)).rejects.toThrow(/invitation_not_found/);

    const expired = await invite(owner, org, "late2@example.com");
    await sql`UPDATE public.invitations SET expires_at = now() - interval '1 minute'
              WHERE token_hash = encode(sha256(convert_to(${expired}, 'UTF8')), 'hex')`;
    const u2 = await createUser(sql, "late2@example.com");
    await expect(accept(u2, expired)).rejects.toThrow(/invitation_expired/);
  });

  it("does not let outsiders or contributors invite", async () => {
    await expect(invite(outsider, org, "x@example.com")).rejects.toThrow(/not_allowed/);
    const contributor = await createUser(sql, "contrib@example.com");
    await accept(contributor, await invite(owner, org, "contrib@example.com"));
    await expect(invite(contributor, org, "y@example.com")).rejects.toThrow(/not_allowed/);
  });

  it("never invites someone as owner", async () => {
    await expect(invite(owner, org, "boss@example.com", "owner")).rejects.toThrow(
      /owner_role_not_invitable/,
    );
  });

  it("does not invite people who are already members", async () => {
    await expect(invite(owner, org, "owner@example.com")).rejects.toThrow(/already_member/);
  });

  it("hides invitations from other organisations", async () => {
    await invite(outsider, otherOrg, "secret@example.com");
    const rows = await asUser(sql, owner, (tx) => tx`SELECT email FROM public.invitations`);
    expect(rows.map((r) => r.email)).not.toContain("secret@example.com");
  });

  it("never stores the raw token", async () => {
    const token = await invite(owner, org, "hash@example.com");
    const rows = await sql`SELECT 1 FROM public.invitations WHERE token_hash = ${token}`;
    expect(rows).toHaveLength(0);
  });
});
