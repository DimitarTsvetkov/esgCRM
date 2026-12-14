// What an organisation may do on its current subscription. Mirrors private.has_paid_access in
// the database, which is what actually blocks uploads, calculations and reports.
import { LIMITS, type Feature, type Plan, type PlanLimits } from "./plans";

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "paused",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface SubscriptionState {
  plan: Plan;
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Has a Stripe subscription behind it (false for the in-app trial). */
  hasStripeSubscription: boolean;
}

/**
 * - trial: in-app trial running (no card)
 * - active: paying (or a Stripe trial after subscribing during the in-app trial)
 * - past_due: a payment failed; Stripe is retrying, access stays open meanwhile
 * - trial_ended: the in-app trial is over and no plan was bought
 * - inactive: the plan was cancelled or never completed
 */
export type AccessState = "trial" | "active" | "past_due" | "trial_ended" | "inactive";

export function accessState(sub: SubscriptionState | null, now: Date = new Date()): AccessState {
  if (!sub) return "inactive";
  switch (sub.status) {
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "trialing": {
      const running = sub.trialEndsAt === null || sub.trialEndsAt.getTime() > now.getTime();
      if (sub.plan === "trial") return running ? "trial" : "trial_ended";
      return running ? "active" : "inactive";
    }
    default:
      return "inactive";
  }
}

export function hasPaidAccess(state: AccessState): boolean {
  return state === "trial" || state === "active" || state === "past_due";
}

const READ_ONLY: PlanLimits = {
  members: 0,
  entities: 1,
  features: { passport: false, vsmeBasic: false, shareLinks: false, actionPlan: false },
};

/** Limits that apply now: the plan's, or read-only when there is no access. */
export function currentLimits(sub: SubscriptionState | null, now: Date = new Date()): PlanLimits {
  if (!sub || !hasPaidAccess(accessState(sub, now))) return READ_ONLY;
  return LIMITS[sub.plan];
}

export function canUseFeature(
  sub: SubscriptionState | null,
  feature: Feature,
  now: Date = new Date(),
): boolean {
  return currentLimits(sub, now).features[feature];
}

/** Whole days left in the trial, rounded up; 0 when it has ended. */
export function trialDaysLeft(sub: SubscriptionState | null, now: Date = new Date()): number {
  if (!sub?.trialEndsAt) return 0;
  const ms = sub.trialEndsAt.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

export function membersLeft(
  sub: SubscriptionState | null,
  used: number,
  now: Date = new Date(),
): number {
  return Math.max(0, currentLimits(sub, now).members - used);
}

export function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
  return typeof value === "string" && (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

/** Reads a subscriptions row (snake_case, as Supabase returns it). */
export function subscriptionFromRow(row: {
  plan: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_subscription_id: string | null;
}): SubscriptionState {
  return {
    plan: (["trial", "starter", "growth"] as const).find((p) => p === row.plan) ?? "trial",
    status: isSubscriptionStatus(row.status) ? row.status : "canceled",
    trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null,
    currentPeriodEnd: row.current_period_end ? new Date(row.current_period_end) : null,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    hasStripeSubscription: row.stripe_subscription_id !== null,
  };
}
