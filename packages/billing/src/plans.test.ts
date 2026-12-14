import { describe, expect, it } from "vitest";
import {
  accessState,
  canUseFeature,
  currentLimits,
  hasPaidAccess,
  membersLeft,
  subscriptionFromRow,
  trialDaysLeft,
  type SubscriptionState,
} from "./access";
import { formatInvoiceNumber, isInvoiceNumber } from "./invoice-number";
import { LIMITS, monthlyCents, PRICES, priceByLookupKey } from "./plans";

const now = new Date("2026-12-13T10:00:00Z");
const sub = (over: Partial<SubscriptionState> = {}): SubscriptionState => ({
  plan: "trial",
  status: "trialing",
  trialEndsAt: new Date("2026-12-20T10:00:00Z"),
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  hasStripeSubscription: false,
  ...over,
});

describe("plans", () => {
  it("has one price per lookup key, all in whole euro cents", () => {
    expect(new Set(PRICES.map((p) => p.lookupKey)).size).toBe(PRICES.length);
    for (const p of PRICES) expect(Number.isInteger(p.amountCents)).toBe(true);
    expect(priceByLookupKey("esg_growth_yearly")?.amountCents).toBe(79_000);
    expect(monthlyCents(priceByLookupKey("esg_starter_yearly")!)).toBe(2_900);
  });

  it("gives Growth everything Starter has", () => {
    for (const [f, on] of Object.entries(LIMITS.starter.features)) {
      if (on) expect(LIMITS.growth.features[f as keyof typeof LIMITS.growth.features]).toBe(true);
    }
    expect(LIMITS.growth.members).toBeGreaterThan(LIMITS.starter.members);
  });
});

describe("access", () => {
  it("runs the trial until its end, then stops new work", () => {
    expect(accessState(sub(), now)).toBe("trial");
    expect(trialDaysLeft(sub(), now)).toBe(7);
    const ended = sub({ trialEndsAt: new Date("2026-12-13T09:59:00Z") });
    expect(accessState(ended, now)).toBe("trial_ended");
    expect(hasPaidAccess(accessState(ended, now))).toBe(false);
    expect(currentLimits(ended, now).members).toBe(0);
    expect(canUseFeature(ended, "passport", now)).toBe(false);
  });

  it("treats a paid plan in a Stripe trial as active", () => {
    const s = sub({ plan: "starter", hasStripeSubscription: true });
    expect(accessState(s, now)).toBe("active");
    expect(canUseFeature(s, "vsmeBasic", now)).toBe(false);
    expect(canUseFeature(s, "passport", now)).toBe(true);
  });

  it("keeps access while a payment is retried, not after cancelling", () => {
    expect(accessState(sub({ plan: "growth", status: "past_due" }), now)).toBe("past_due");
    expect(accessState(sub({ plan: "growth", status: "canceled" }), now)).toBe("inactive");
    expect(accessState(sub({ plan: "growth", status: "unpaid" }), now)).toBe("inactive");
    expect(accessState(null, now)).toBe("inactive");
  });

  it("counts people left on the plan", () => {
    expect(membersLeft(sub({ plan: "starter", status: "active" }), 1, now)).toBe(1);
    expect(membersLeft(sub({ plan: "starter", status: "active" }), 3, now)).toBe(0);
  });

  it("reads a database row", () => {
    const s = subscriptionFromRow({
      plan: "growth",
      status: "active",
      trial_ends_at: null,
      current_period_end: "2027-12-13T00:00:00Z",
      cancel_at_period_end: true,
      stripe_subscription_id: "sub_1",
    });
    expect(s).toMatchObject({ plan: "growth", status: "active", hasStripeSubscription: true });
    expect(s.currentPeriodEnd?.getUTCFullYear()).toBe(2027);
  });
});

describe("invoice numbers", () => {
  it("are ten digits", () => {
    expect(formatInvoiceNumber(1)).toBe("0000000001");
    expect(formatInvoiceNumber(9_999_999_999)).toBe("9999999999");
    expect(() => formatInvoiceNumber(0)).toThrow();
    expect(isInvoiceNumber("0000000042")).toBe(true);
    expect(isInvoiceNumber("42")).toBe(false);
    expect(isInvoiceNumber("0000000000")).toBe(false);
  });
});
