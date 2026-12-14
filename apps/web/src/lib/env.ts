// Public Supabase settings. Both are safe to expose to the browser; access is enforced by RLS.
// Local defaults match `pnpm db:start`, so the app runs without a .env file in development.
const LOCAL_URL = "http://127.0.0.1:54321";

export function supabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? LOCAL_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY is not set. Copy .env.example to apps/web/.env.local " +
        "and paste the anon key printed by `pnpm db:start`.",
    );
  }
  return { url, anonKey };
}

/** The public origin of this app, used in invite links and auth redirects. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
