"use server";

import { LEGAL_VERSIONS } from "@esg/auth";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@esg/i18n";
import { headers } from "next/headers";
import { redirect as nextRedirect } from "next/navigation";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { siteUrl } from "@/lib/env";
import { authErrorKey, safeNextPath } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export interface AuthState {
  error?: string | undefined;
  info?: { key: "magicLinkSent" | "checkEmail"; email: string };
  /** What the person typed (never the password), shown again after an error. */
  values?: { fullName?: string; email?: string; acceptTerms?: boolean };
  /** Changes on every answer, so the form is drawn again with the values above. */
  attempt?: number;
}

function typed(formData: FormData): NonNullable<AuthState["values"]> {
  return {
    fullName: String(formData.get("fullName") ?? "").slice(0, 200),
    email: String(formData.get("email") ?? "").slice(0, 320),
    acceptTerms: formData.get("acceptTerms") === "on",
  };
}

const base = z.object({
  locale: z.string().refine(isLocale),
  next: z.string().optional(),
  email: z.string().trim().toLowerCase().email(),
});

function parse<T extends z.ZodTypeAny>(schema: T, formData: FormData) {
  return schema.safeParse(Object.fromEntries(formData));
}

async function origin() {
  // Prefer the configured site URL; fall back to the request's own host in development.
  if (process.env.NEXT_PUBLIC_SITE_URL) return siteUrl();
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

async function callbackUrl(locale: Locale, next: string | undefined) {
  const path = `/${locale}${safeNextPath(next)}`;
  return `${await origin()}/auth/callback?next=${encodeURIComponent(path)}`;
}

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = parse(base.extend({ password: z.string().min(1) }), formData);
  const again = { values: typed(formData), attempt: Date.now() };
  if (!parsed.success) return { error: "invalidEmail", ...again };
  const { email, password, locale, next } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorKey(error), ...again };
  // On the default (Bulgarian) URL, open the language the user picked last time.
  let target = locale as Locale;
  if (target === DEFAULT_LOCALE) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("locale")
      .eq("id", data.user.id)
      .maybeSingle();
    if (isLocale(profile?.locale)) target = profile.locale;
  }
  redirect({ href: safeNextPath(next), locale: target });
  return {};
}

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = parse(
    base.extend({
      password: z.string().min(8),
      fullName: z.string().trim().min(1).max(200),
      acceptTerms: z.literal("on"),
    }),
    formData,
  );
  const again = { values: typed(formData), attempt: Date.now() };
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return {
      ...again,
      error:
        field === "password"
          ? "auth.weakPassword"
          : field === "email"
            ? "invalidEmail"
            : field === "acceptTerms"
              ? "legal.acceptRequired"
              : "required",
    };
  }
  const { email, password, fullName, locale, next } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // The database records these versions as accepted when the account is created (0044).
      data: {
        full_name: fullName,
        locale,
        terms_version: LEGAL_VERSIONS.terms,
        privacy_version: LEGAL_VERSIONS.privacy,
      },
      emailRedirectTo: await callbackUrl(locale as Locale, next),
    },
  });
  if (error) return { error: authErrorKey(error), ...again };
  // With email confirmation on, there is no session until the user clicks the link.
  if (!data.session) return { info: { key: "checkEmail", email } };
  redirect({ href: safeNextPath(next), locale: locale as Locale });
  return {};
}

export async function sendMagicLink(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = parse(base, formData);
  if (!parsed.success) return { error: "invalidEmail" };
  const { email, locale, next } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: await callbackUrl(locale as Locale, next), data: { locale } },
  });
  if (error) return { error: authErrorKey(error) };
  return { info: { key: "magicLinkSent", email } };
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  const locale = isLocale(formData.get("locale")) ? (formData.get("locale") as Locale) : "bg";
  const next = formData.get("next")?.toString();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(locale, next) },
  });
  if (error || !data.url) {
    redirect({ href: { pathname: "/login", query: { error: authErrorKey(error) } }, locale });
    return;
  }
  nextRedirect(data.url);
}

export async function signOut(formData: FormData): Promise<void> {
  const locale = isLocale(formData.get("locale")) ? (formData.get("locale") as Locale) : "bg";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect({ href: "/login", locale });
}
