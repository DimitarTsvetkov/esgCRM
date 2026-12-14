// CLI: pnpm db:seed  (uses DATABASE_URL, defaults to local Supabase)
import postgres from "postgres";
import { seed } from "./seed";

const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const host = new URL(url).hostname;
const isLocal = ["127.0.0.1", "localhost", "::1", "db", "postgres"].includes(host);
if (!isLocal && process.env.ALLOW_REMOTE_SEED !== "yes") {
  console.error(
    `Refusing to seed mock data into ${host}. Mock data is for local databases only.\n` +
      "If this really is a disposable preview database, set ALLOW_REMOTE_SEED=yes.",
  );
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await seed(sql);
  console.log(`Seeded mock data into ${host}.`);
} finally {
  await sql.end();
}
