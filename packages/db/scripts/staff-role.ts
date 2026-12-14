// CLI: pnpm staff:role <email> <role>     give a platform staff role (docs/plan/10 §2)
//      pnpm staff:role <email> --remove   take it away
// The first platform owner can only be made here, with direct database access. After that,
// platform owners manage staff on the /staff/team page. The person must have signed up already.
import postgres from "postgres";

const ROLES = [
  "platform_owner",
  "platform_admin",
  "support_agent",
  "data_steward",
  "support_readonly",
];
const [email, role] = process.argv.slice(2);
if (!email || !role || (role !== "--remove" && !ROLES.includes(role))) {
  console.error(`Usage: pnpm staff:role <email> <${ROLES.join("|")}|--remove>`);
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const [user] = await sql`SELECT id FROM auth.users WHERE lower(email) = lower(${email})`;
  if (!user) throw new Error(`No user with the email ${email}. Sign up first.`);
  await sql.begin(async (tx) => {
    if (role === "--remove") {
      await tx`DELETE FROM public.platform_staff WHERE user_id = ${user.id}`;
      await tx`UPDATE public.support_access SET status = 'ended', ended_at = now()
        WHERE staff_user_id = ${user.id} AND status IN ('requested', 'active')`;
    } else {
      await tx`INSERT INTO public.platform_staff (user_id, role) VALUES (${user.id}, ${role})
        ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, granted_by = NULL, granted_at = now()`;
    }
    await tx`INSERT INTO public.staff_audit_log (actor_id, action, details)
      VALUES (NULL, ${role === "--remove" ? "staff.removed" : "staff.role_set"},
        ${sql.json({ userId: user.id, to: role === "--remove" ? null : role, via: "cli" })})`;
  });
  console.log(role === "--remove" ? `Removed staff role of ${email}.` : `${email} is now ${role}.`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
