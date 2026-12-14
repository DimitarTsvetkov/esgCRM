import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Creates a fresh database, installs the Supabase shim and runs all migrations. */
export async function setupDatabase({
  migrate: runMigrations = true,
}: { migrate?: boolean } = {}): Promise<{
  sql: postgres.Sql;
  teardown: () => Promise<void>;
}> {
  if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is not set");
  const admin = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
  const dbName = `esg_test_${randomUUID().replaceAll("-", "")}`;
  await admin.unsafe(`CREATE DATABASE ${dbName}`);

  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${dbName}`;
  const sql = postgres(url.toString(), { max: 4, onnotice: () => {} });
  await sql.unsafe(readFileSync(here("./supabase-shim.sql"), "utf8"));
  if (runMigrations) await migrate(drizzle(sql), { migrationsFolder: here("../migrations") });

  return {
    sql,
    teardown: async () => {
      await sql.end();
      await admin.unsafe(`DROP DATABASE ${dbName} WITH (FORCE)`);
      await admin.end();
    },
  };
}

/** Creates an auth user (as the superuser, like Supabase Auth would) and returns its id. */
export async function createUser(sql: postgres.Sql, email?: string): Promise<string> {
  const id = randomUUID();
  await sql`INSERT INTO auth.users (id, email) VALUES (${id}, ${email ?? `${id}@example.com`})`;
  return id;
}

/** The email a test user was created with (used as the JWT email claim). */
async function emailOf(sql: postgres.Sql | postgres.TransactionSql, userId: string) {
  const [row] = await sql`SELECT email FROM auth.users WHERE id = ${userId}`;
  return (row?.email as string | undefined) ?? null;
}

/**
 * Runs fn inside a transaction as the given signed-in user, the way Supabase's API does:
 * role "authenticated" plus the user's id in the JWT claims. The transaction is rolled back
 * only if fn throws.
 */
export async function asUser<T>(
  sql: postgres.Sql,
  userId: string | null,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return (await sql.begin(async (tx) => {
    const claims = userId
      ? { sub: userId, role: "authenticated", email: await emailOf(tx, userId) }
      : { role: "anon" };
    await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
    await tx.unsafe(`SET LOCAL ROLE ${userId ? "authenticated" : "anon"}`);
    return fn(tx);
  })) as T;
}

/** Give a contributor every work section (contributors may only edit assigned sections). */
export async function assignAllSections(
  sql: postgres.Sql,
  org: string,
  userId: string,
): Promise<void> {
  await sql`
    INSERT INTO public.section_assignments (organization_id, membership_id, section)
    SELECT m.organization_id, m.id, s.section::public.work_section
    FROM public.memberships m
    CROSS JOIN unnest(enum_range(NULL::public.work_section)) AS s(section)
    WHERE m.organization_id = ${org} AND m.user_id = ${userId}
    ON CONFLICT DO NOTHING`;
}
