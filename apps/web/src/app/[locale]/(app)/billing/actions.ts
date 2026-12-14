"use server";

import { can } from "@esg/auth";
import { priceByLookupKey } from "@esg/billing";
import {
  createCheckoutSession,
  createCustomer,
  createPortalSession,
  isStripeConfigured,
  stripeClient,
} from "@esg/billing/stripe";
import { isLocale, type Locale } from "@esg/i18n";
import { redirect as nextRedirect } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { siteUrl } from "@/lib/env";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  if (!can(active!.role, "billing.manage") || active!.organizationType !== "sme") {
    redirect({ href: "/billing", locale });
  }
  if (!isStripeConfigured()) redirect({ href: "/billing?error=not_configured", locale });
  return { locale, user: user!, active: active! };
}

async function subscriptionRow(orgId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, status, trial_ends_at, plan")
    .eq("organization_id", orgId)
    .single();
  if (error) throw error;
  return { admin, row: data };
}

/** Sends the owner to Stripe Checkout for the chosen price. */
export async function startCheckoutAction(formData: FormData): Promise<void> {
  const { locale, user, active } = await context(formData);
  const price = priceByLookupKey(String(formData.get("price") ?? ""));
  if (!price) redirect({ href: "/billing?error=failed", locale });
  // The invoice must name the company by its ЕИК, so ask for it before taking a payment.
  const { data: org } = await (
    await createClient()
  )
    .from("organizations")
    .select("eik, vat_no, country")
    .eq("id", active.organizationId)
    .single();
  if (org && org.country === "BG" && !org.eik && !org.vat_no) {
    redirect({ href: "/billing?error=eik_missing", locale });
  }
  let url: string;
  try {
    const stripe = stripeClient();
    const { admin, row } = await subscriptionRow(active.organizationId);
    const live =
      row.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(row.status);
    let customerId = row.stripe_customer_id as string | null;
    if (!customerId) {
      customerId = await createCustomer(
        stripe,
        { id: active.organizationId, legal_name: active.organizationName, locale },
        user.email ?? null,
      );
      const { error } = await admin
        .from("subscriptions")
        .update({ stripe_customer_id: customerId })
        .eq("organization_id", active.organizationId);
      if (error) throw error;
    }
    const back = `${siteUrl()}/${locale}/billing`;
    url = live
      ? // Already subscribed: plan changes go through the portal, never a second subscription.
        await createPortalSession(stripe, { customerId, returnUrl: back, locale })
      : await createCheckoutSession(stripe, {
          organizationId: active.organizationId,
          customerId,
          price: price!,
          locale,
          successUrl: `${back}?checkout=success`,
          cancelUrl: `${back}?checkout=cancel`,
          trialEndsAt:
            row.plan === "trial" && row.trial_ends_at
              ? new Date(row.trial_ends_at as string)
              : null,
        });
  } catch (e) {
    console.error("checkout failed", e instanceof Error ? e.message : e);
    redirect({ href: "/billing?error=failed", locale });
  }
  nextRedirect(url!);
}

/** Opens Stripe's customer portal: change plan, update the card, cancel. */
export async function openPortalAction(formData: FormData): Promise<void> {
  const { locale, active } = await context(formData);
  let url: string;
  try {
    const { row } = await subscriptionRow(active.organizationId);
    if (!row.stripe_customer_id) redirect({ href: "/billing?error=failed", locale });
    url = await createPortalSession(stripeClient(), {
      customerId: row.stripe_customer_id as string,
      returnUrl: `${siteUrl()}/${locale}/billing`,
      locale,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "NEXT_REDIRECT") throw e;
    console.error("portal failed", e instanceof Error ? e.message : e);
    redirect({ href: "/billing?error=failed", locale });
  }
  nextRedirect(url!);
}
