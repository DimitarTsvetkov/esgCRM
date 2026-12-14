import { describe, expect, it } from "vitest";
import { launchChecks, parseDotenv } from "./launch-check";

const failing = (env: Record<string, string>) =>
  launchChecks(env)
    .filter((c) => !c.ok && c.level === "error")
    .map((c) => c.id);

const GOOD = {
  NEXT_PUBLIC_SITE_URL: "https://app.example.bg",
  NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  DATABASE_URL: "postgresql://u:p@db.abc.supabase.co:5432/postgres",
  ANTHROPIC_API_KEY: "key",
  STRIPE_SECRET_KEY: "sk_live_x",
  STRIPE_WEBHOOK_SECRET: "whsec_x",
  RESEND_API_KEY: "re_live",
  EMAIL_FROM: "ESG CRM <no-reply@esg.bg>",
  CRON_SECRET: "x".repeat(40),
  SELLER_NAME: "ЕСГ ЕООД",
  SELLER_EIK: "831642181",
  SELLER_ADDRESS: "София",
  SELLER_VAT_NO: "BG831642181",
  LEGAL_CONTACT_EMAIL: "privacy@esg.bg",
  VERIFY_HASH_SALT: "y".repeat(32),
  CHROMIUM_PATH: "/usr/bin/chromium",
};

describe("launch check", () => {
  it("passes a complete production environment except the draft legal texts", () => {
    expect(failing(GOOD)).toEqual(["legal-reviewed"]);
  });
  it("catches local and test settings", () => {
    const local = {
      ...GOOD,
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      ANTHROPIC_BASE_URL: "http://127.0.0.1:12111",
      STRIPE_SECRET_KEY: "sk_test_x",
      STRIPE_API_BASE_URL: "http://127.0.0.1:12111",
      RESEND_API_KEY: "re_test_fake",
      EMAIL_FROM: "x@example.com",
      CRON_SECRET: "short",
      SELLER_EIK: "123",
      FEATURE_PARTNER_WORKSPACES: "on",
      VERIFY_HASH_SALT: "esg-crm-local",
      ALLOW_REMOTE_SEED: "1",
    };
    expect(failing(local)).toEqual([
      "site-url",
      "supabase-url",
      "no-remote-seed",
      "anthropic-base",
      "stripe-live",
      "stripe-base",
      "resend-key",
      "email-from",
      "cron-secret",
      "seller-eik",
      "legal-reviewed",
      "verify-salt",
      "partners-off",
    ]);
  });
  it("reads a pulled env file", () => {
    expect(parseDotenv('A=1\n# c\nexport B="two words"\nC=x # note\n')).toEqual({
      A: "1",
      B: "two words",
      C: "x",
    });
  });
});
