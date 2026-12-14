// Minimal Stripe objects for tests (only the fields the code reads).
import type Stripe from "stripe";

export function stripeInvoice(over: Record<string, unknown> = {}): Stripe.Invoice {
  return {
    id: "in_test_1",
    object: "invoice",
    status: "paid",
    currency: "eur",
    customer: "cus_test_1",
    customer_address: {
      line1: "ul. Rakovski 1",
      line2: null,
      postal_code: "1000",
      city: "Sofia",
      state: null,
      country: "BG",
    },
    customer_tax_ids: [],
    status_transitions: {
      paid_at: Date.parse("2026-12-12T22:30:00Z") / 1000,
      finalized_at: null,
      marked_uncollectible_at: null,
      voided_at: null,
    },
    parent: {
      type: "subscription_details",
      quote_details: null,
      subscription_details: { subscription: "sub_test_1", metadata: { organization_id: "org-1" } },
    },
    lines: {
      object: "list",
      has_more: false,
      url: "",
      data: [
        {
          id: "il_1",
          amount: 79_000,
          description: "1 × Growth (at €790.00 / year)",
          quantity: 1,
          period: {
            start: Date.parse("2026-12-12T22:30:00Z") / 1000,
            end: Date.parse("2027-12-12T22:30:00Z") / 1000,
          },
          pricing: {
            type: "price_details",
            price_details: { price: "price_gy", product: "prod_g" },
          },
          parent: {
            type: "subscription_item_details",
            subscription_item_details: { proration: false },
          },
        },
      ],
    },
    total: 94_800,
    total_taxes: [
      {
        amount: 15_800,
        taxable_amount: 79_000,
        tax_behavior: "exclusive",
        taxability_reason: "standard_rated",
        tax_rate_details: { tax_rate: "txr_1" },
        type: "tax_rate_details",
      },
    ],
    ...over,
  } as unknown as Stripe.Invoice;
}

export function stripeSubscription(over: Record<string, unknown> = {}): Stripe.Subscription {
  return {
    id: "sub_test_1",
    object: "subscription",
    customer: "cus_test_1",
    status: "active",
    cancel_at_period_end: false,
    canceled_at: null,
    trial_end: null,
    metadata: { organization_id: "org-1" },
    items: {
      object: "list",
      has_more: false,
      url: "",
      data: [
        {
          id: "si_1",
          quantity: 1,
          current_period_end: Date.parse("2027-12-12T22:30:00Z") / 1000,
          price: { id: "price_gy", lookup_key: "esg_growth_yearly" },
        },
      ],
    },
    ...over,
  } as unknown as Stripe.Subscription;
}
