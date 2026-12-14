/**
 * Launch check (step 2.11): tests a production environment before going live. Pure: it only
 * reads the variables it is given, so the same rules run in the CLI (pnpm launch:check) and tests.
 * It never prints a secret's value.
 */
import { isDraftVersion, LEGAL_VERSIONS } from "@esg/auth";
import { validateEik } from "@esg/validation";
import { missingLegalValues } from "./legal-core";

export type Env = Record<string, string | undefined>;
export interface CheckResult {
  id: string;
  level: "error" | "warning";
  ok: boolean;
  message: string;
}

const set = (v: string | undefined) => v != null && v.trim() !== "";
const isLocalHost = (url: string) => {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".local");
  } catch {
    return true;
  }
};
const httpsPublic = (v: string | undefined) =>
  set(v) && v!.startsWith("https://") && !isLocalHost(v!);

export function launchChecks(env: Env): CheckResult[] {
  const out: CheckResult[] = [];
  const add = (id: string, ok: boolean, message: string, level: CheckResult["level"] = "error") =>
    out.push({ id, level, ok, message });

  // Site and database
  add(
    "site-url",
    httpsPublic(env.NEXT_PUBLIC_SITE_URL),
    "NEXT_PUBLIC_SITE_URL is a public https address",
  );
  add(
    "supabase-url",
    httpsPublic(env.NEXT_PUBLIC_SUPABASE_URL),
    "NEXT_PUBLIC_SUPABASE_URL points at the hosted Supabase project (https, not local)",
  );
  add(
    "supabase-anon",
    set(env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    "NEXT_PUBLIC_SUPABASE_ANON_KEY is set",
  );
  add("supabase-service", set(env.SUPABASE_SERVICE_ROLE_KEY), "SUPABASE_SERVICE_ROLE_KEY is set");
  add(
    "database-url",
    set(env.DATABASE_URL) && !/@(127\.0\.0\.1|localhost)[:/]/.test(env.DATABASE_URL!),
    "DATABASE_URL (migrations) points at the hosted database",
    "warning",
  );
  add(
    "no-remote-seed",
    !set(env.ALLOW_REMOTE_SEED),
    "ALLOW_REMOTE_SEED is not set (no mock data in production)",
  );

  // Claude (categorisation)
  add("anthropic-key", set(env.ANTHROPIC_API_KEY), "ANTHROPIC_API_KEY is set");
  add(
    "anthropic-base",
    !set(env.ANTHROPIC_BASE_URL),
    "ANTHROPIC_BASE_URL is not set (no test server)",
  );

  // Stripe (billing)
  add(
    "stripe-live",
    (env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_"),
    "STRIPE_SECRET_KEY is a live key (sk_live_…)",
  );
  add(
    "stripe-webhook",
    (env.STRIPE_WEBHOOK_SECRET ?? "").startsWith("whsec_"),
    "STRIPE_WEBHOOK_SECRET is set (whsec_…)",
  );
  add(
    "stripe-base",
    !set(env.STRIPE_API_BASE_URL),
    "STRIPE_API_BASE_URL is not set (no fake Stripe)",
  );

  // E-mail and scheduled jobs
  add(
    "resend-key",
    set(env.RESEND_API_KEY) && env.RESEND_API_KEY !== "re_test_fake",
    "RESEND_API_KEY is a real key",
  );
  add(
    "resend-base",
    !set(env.RESEND_API_BASE_URL),
    "RESEND_API_BASE_URL is not set (no fake Resend)",
  );
  add(
    "email-from",
    set(env.EMAIL_FROM) && !/example\.(com|org|net)/i.test(env.EMAIL_FROM!),
    "EMAIL_FROM uses your own verified domain",
  );
  add(
    "cron-secret",
    (env.CRON_SECRET ?? "").length >= 32,
    "CRON_SECRET has at least 32 characters",
  );

  // Invoices and legal texts
  add("seller-name", set(env.SELLER_NAME), "SELLER_NAME is set (invoices, legal texts)");
  add("seller-eik", validateEik(env.SELLER_EIK ?? "").valid, "SELLER_EIK is a valid ЕИК");
  add("seller-address", set(env.SELLER_ADDRESS), "SELLER_ADDRESS is set");
  add(
    "seller-vat",
    set(env.SELLER_VAT_NO),
    "SELLER_VAT_NO is set (leave empty only if not VAT-registered)",
    "warning",
  );
  const missing = missingLegalValues(env);
  add(
    "legal-values",
    missing.length === 0,
    missing.length
      ? `Legal texts still miss: ${missing.join(", ")}`
      : "Legal texts have the operator's details",
  );
  const drafts = (Object.entries(LEGAL_VERSIONS) as [string, string][]).filter(([, v]) =>
    isDraftVersion(v),
  );
  add(
    "legal-reviewed",
    drafts.length === 0,
    drafts.length
      ? `Legal texts are still drafts: ${drafts.map(([d]) => d).join(", ")} (lawyer review, then new versions in packages/auth/src/legal.ts)`
      : "Legal texts are reviewed versions",
  );

  // Security and launch scope
  add(
    "verify-salt",
    (env.VERIFY_HASH_SALT ?? "").length >= 16 && env.VERIFY_HASH_SALT !== "esg-crm-local",
    "VERIFY_HASH_SALT is a long random value",
  );
  add(
    "partners-off",
    (env.FEATURE_PARTNER_WORKSPACES ?? "").toLowerCase() !== "on",
    "FEATURE_PARTNER_WORKSPACES is off (SME-first launch)",
  );
  add(
    "chromium",
    set(env.CHROMIUM_PATH) || set(env.VERCEL) || env.PDF_CHROMIUM === "serverless",
    "PDFs have a Chromium: CHROMIUM_PATH, or the packed one on Vercel (PDF_CHROMIUM=serverless elsewhere)",
    "warning",
  );
  return out;
}

/** Reads KEY=value lines (a pulled .env file). Quotes are removed; comments and blanks skipped. */
export function parseDotenv(text: string): Env {
  const env: Env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2]!;
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    env[m[1]!] = v;
  }
  return env;
}
