// Stripe client and the calls the app makes. Server only: needs STRIPE_SECRET_KEY.
import Stripe from "stripe";
import { PRICES, priceByLookupKey, type Price } from "./plans";

export const STRIPE_API_VERSION = "2026-11-18.endive" as const;

export function stripeClient(
  secretKey: string | undefined = process.env.STRIPE_SECRET_KEY,
  options: { host?: string; port?: number; protocol?: "http" | "https" } = {},
): Stripe {
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not set");
  // Local testing only: STRIPE_API_BASE_URL points the SDK at a stand-in server.
  const base = process.env.STRIPE_API_BASE_URL;
  if (base && !options.host) {
    const u = new URL(base);
    options = {
      host: u.hostname,
      port: Number(u.port || (u.protocol === "https:" ? 443 : 80)),
      protocol: u.protocol === "https:" ? "https" : "http",
    };
  }
  return new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    appInfo: { name: "esg-platform" },
    maxNetworkRetries: 2,
    ...options,
  });
}

export function isStripeConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
}

/** Stripe price id → our lookup key, for every price in the catalogue. */
export async function lookupKeysByPriceId(stripe: Stripe): Promise<Map<string, string>> {
  const res = await stripe.prices.list({
    lookup_keys: PRICES.map((p) => p.lookupKey),
    limit: 100,
  });
  const map = new Map<string, string>();
  for (const p of res.data) if (p.lookup_key) map.set(p.id, p.lookup_key);
  return map;
}

export async function stripePriceId(stripe: Stripe, price: Price): Promise<string> {
  const res = await stripe.prices.list({ lookup_keys: [price.lookupKey], active: true, limit: 1 });
  const found = res.data[0];
  if (!found) throw new Error(`price_not_set_up:${price.lookupKey}`);
  return found.id;
}

export async function createCustomer(
  stripe: Stripe,
  org: { id: string; legal_name: string; locale: "bg" | "en" },
  email: string | null,
): Promise<string> {
  const customer = await stripe.customers.create(
    {
      name: org.legal_name,
      ...(email ? { email } : {}),
      preferred_locales: [org.locale],
      metadata: { organization_id: org.id },
    },
    { idempotencyKey: `customer-${org.id}` },
  );
  return customer.id;
}

export async function createCheckoutSession(
  stripe: Stripe,
  input: {
    organizationId: string;
    customerId: string;
    price: Price;
    locale: "bg" | "en";
    successUrl: string;
    cancelUrl: string;
    /** End of the in-app trial: paying starts then, so trial days are never lost. */
    trialEndsAt: Date | null;
    now?: Date;
  },
): Promise<string> {
  const now = input.now ?? new Date();
  const priceId = await stripePriceId(stripe, input.price);
  // Stripe needs a trial end at least 48 hours ahead; shorter remainders are dropped.
  const keepTrial =
    input.trialEndsAt !== null && input.trialEndsAt.getTime() - now.getTime() > 49 * 3_600_000;
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: input.customerId,
    customer_update: { address: "auto", name: "auto" },
    client_reference_id: input.organizationId,
    line_items: [{ price: priceId, quantity: 1 }],
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    locale: input.locale,
    metadata: { organization_id: input.organizationId },
    subscription_data: {
      metadata: { organization_id: input.organizationId, plan: input.price.plan },
      ...(keepTrial && input.trialEndsAt
        ? { trial_end: Math.floor(input.trialEndsAt.getTime() / 1000) }
        : {}),
    },
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  });
  if (!session.url) throw new Error("checkout_without_url");
  return session.url;
}

export const PORTAL_METADATA_KEY = "esg_portal";

/** The portal settings made by `pnpm billing:setup`, or null to use the account's default. */
export async function portalConfigurationId(stripe: Stripe): Promise<string | null> {
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  return list.data.find((c) => c.metadata?.[PORTAL_METADATA_KEY] === "1")?.id ?? null;
}

export async function createPortalSession(
  stripe: Stripe,
  input: { customerId: string; returnUrl: string; locale: "bg" | "en" },
): Promise<string> {
  const configuration = await portalConfigurationId(stripe);
  const session = await stripe.billingPortal.sessions.create({
    customer: input.customerId,
    ...(configuration ? { configuration } : {}),
    return_url: input.returnUrl,
    locale: input.locale,
  });
  return session.url;
}

export { priceByLookupKey };
export type { Stripe };
