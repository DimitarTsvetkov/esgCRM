// Creates the products, prices and customer-portal settings in Stripe from src/plans.ts.
// Safe to run again: existing prices are found by lookup key and left alone.
// Usage: STRIPE_SECRET_KEY=sk_test_... pnpm --filter @esg/billing billing:setup
import { PRICES, type PaidPlan } from "../src/plans";
import {
  PORTAL_METADATA_KEY,
  portalConfigurationId,
  stripeClient,
  type Stripe,
} from "../src/stripe";
import { WEBHOOK_EVENTS } from "../src/webhook";

// Stripe Tax code "Software as a service (SaaS) - business use".
const TAX_CODE = "txcd_10103001";
const PRODUCT_NAMES: Record<PaidPlan, string> = {
  starter: "ESG platform Starter",
  growth: "ESG platform Growth",
};

async function main() {
  const stripe = stripeClient();
  if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") && !process.argv.includes("--live")) {
    throw new Error("Refusing to run with a live key. Pass --live if you really mean it.");
  }

  const productIds = new Map<PaidPlan, string>();
  for (const plan of Object.keys(PRODUCT_NAMES) as PaidPlan[]) {
    const found = await stripe.products.search({ query: `metadata['esg_plan']:'${plan}'` });
    const product =
      found.data[0] ??
      (await stripe.products.create({
        name: PRODUCT_NAMES[plan],
        tax_code: TAX_CODE,
        metadata: { esg_plan: plan },
      }));
    productIds.set(plan, product.id);
    console.log(`product ${plan}: ${product.id}`);
  }

  const priceIds: string[] = [];
  for (const p of PRICES) {
    const existing = await stripe.prices.list({ lookup_keys: [p.lookupKey], limit: 1 });
    let id = existing.data[0]?.id;
    if (existing.data[0] && existing.data[0].unit_amount !== p.amountCents) {
      console.warn(
        `price ${p.lookupKey} is ${existing.data[0].unit_amount} in Stripe, ${p.amountCents} in plans.ts. ` +
          "Prices are not changed by this script: create a new price and move the lookup key in the dashboard.",
      );
    }
    if (!id) {
      const price = await stripe.prices.create({
        product: productIds.get(p.plan)!,
        currency: "eur",
        unit_amount: p.amountCents,
        recurring: { interval: p.interval },
        tax_behavior: "exclusive",
        lookup_key: p.lookupKey,
        metadata: { esg_plan: p.plan },
      });
      id = price.id;
    }
    priceIds.push(id);
    console.log(`price ${p.lookupKey}: ${id}`);
  }

  // Customer portal: change plan, update card, cancel at period end. Stripe's own invoice list is
  // hidden: the legal invoices are the app's own (Bulgarian VAT Act), shown on the billing page.
  const settings = {
    business_profile: { headline: "ESG platform" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["address", "tax_id", "name"] },
      invoice_history: { enabled: false },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products: [...productIds.entries()].map(([plan, product]) => ({
          product,
          prices: PRICES.filter((p) => p.plan === plan).map((p) => priceIds[PRICES.indexOf(p)]!),
        })),
      },
    },
    default_return_url: process.env.SITE_URL ? `${process.env.SITE_URL}/bg/billing` : null,
    metadata: { [PORTAL_METADATA_KEY]: "1" },
  } satisfies Stripe.BillingPortal.ConfigurationCreateParams;
  const current = await portalConfigurationId(stripe);
  const portal = current
    ? await stripe.billingPortal.configurations.update(current, { ...settings, active: true })
    : await stripe.billingPortal.configurations.create(settings);
  console.log(`portal configuration: ${portal.id}`);

  console.log("\nWebhook: point an endpoint at <site>/api/stripe/webhook with these events:");
  console.log(WEBHOOK_EVENTS.join("\n"));
  console.log("Local testing: stripe listen --forward-to localhost:3000/api/stripe/webhook");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
