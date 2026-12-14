// The plans, their prices and limits, in one place (docs/plan/00-master-plan.md, pricing
// hypothesis). Prices are in euro cents without VAT; Stripe Tax adds VAT at checkout.
// The database enforces the same people limits (migrations/0017_billing_rls.sql,
// private.member_limit); a test keeps the two in step.

export const PLANS = ["trial", "starter", "growth"] as const;
export type Plan = (typeof PLANS)[number];
export const PAID_PLANS = ["starter", "growth"] as const satisfies readonly Plan[];
export type PaidPlan = (typeof PAID_PLANS)[number];
export type BillingInterval = "month" | "year";

export const TRIAL_DAYS = 14;

export const FEATURES = ["passport", "vsmeBasic", "shareLinks", "actionPlan"] as const;
export type Feature = (typeof FEATURES)[number];

export interface PlanLimits {
  /** Active members plus open invitations. */
  members: number;
  /** Legal entities per subscription. */
  entities: number;
  features: Readonly<Record<Feature, boolean>>;
}

export const LIMITS: Readonly<Record<Plan, PlanLimits>> = {
  // The trial shows everything Growth has, so people can judge the full product.
  trial: {
    members: 5,
    entities: 1,
    features: { passport: true, vsmeBasic: true, shareLinks: true, actionPlan: true },
  },
  starter: {
    members: 2,
    entities: 1,
    features: { passport: true, vsmeBasic: false, shareLinks: false, actionPlan: false },
  },
  growth: {
    members: 5,
    entities: 1,
    features: { passport: true, vsmeBasic: true, shareLinks: true, actionPlan: true },
  },
};

export interface Price {
  /** Stripe lookup key; `pnpm billing:setup` creates the price under this key. */
  lookupKey: string;
  plan: PaidPlan;
  interval: BillingInterval;
  /** Euro cents per interval, without VAT. */
  amountCents: number;
}

// Starter is sold yearly only (≈ €29 a month). Growth yearly = 10 months' price (2 months free).
export const PRICES: readonly Price[] = [
  { lookupKey: "esg_starter_yearly", plan: "starter", interval: "year", amountCents: 34_800 },
  { lookupKey: "esg_growth_monthly", plan: "growth", interval: "month", amountCents: 7_900 },
  { lookupKey: "esg_growth_yearly", plan: "growth", interval: "year", amountCents: 79_000 },
];

export function priceByLookupKey(key: string | null | undefined): Price | undefined {
  return PRICES.find((p) => p.lookupKey === key);
}

export function pricesFor(plan: PaidPlan): Price[] {
  return PRICES.filter((p) => p.plan === plan);
}

export function isPaidPlan(value: unknown): value is PaidPlan {
  return typeof value === "string" && (PAID_PLANS as readonly string[]).includes(value);
}

/** Monthly equivalent in cents, for "≈ €29 / month" labels. */
export function monthlyCents(price: Price): number {
  return price.interval === "year" ? Math.round(price.amountCents / 12) : price.amountCents;
}
