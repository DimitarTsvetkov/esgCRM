import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { stripeInvoice, stripeSubscription } from "./fixtures";
import type { InvoiceRecord, Party } from "./invoice";
import type { ViesResult } from "./vies";
import { handleStripeEvent, type BillingStore, type SubscriptionPatch } from "./webhook";

const seller: Party = {
  name: "Example Platform OOD",
  eik: "131468980",
  vatNo: "BG131468980",
  address: "Sofia",
  country: "BG",
};

function memoryStore() {
  const events = new Map<string, boolean>();
  const subs = new Map<string, SubscriptionPatch>();
  const invoices: InvoiceRecord[] = [];
  const store: BillingStore = {
    async claimEvent(id) {
      if (events.get(id)) return false;
      events.set(id, false);
      return true;
    },
    async markProcessed(id) {
      events.set(id, true);
    },
    async orgByCustomer(c) {
      for (const [org, s] of subs) if (s.stripe_customer_id === c) return org;
      return null;
    },
    async organization(id) {
      return { id, legal_name: "A Logistics OOD", eik: "175074752", vat_no: null };
    },
    async saveSubscription(org, patch) {
      subs.set(org, patch);
    },
    async recordInvoice(r) {
      const dupe = invoices.find((i) => i.stripe_invoice_id === r.stripe_invoice_id);
      if (dupe) return { number: "0000000001", created: false };
      invoices.push(r);
      return { number: String(invoices.length).padStart(10, "0"), created: true };
    },
  };
  return { store, subs, invoices, events };
}

function fakeStripe(sub = stripeSubscription(), invoice = stripeInvoice()) {
  return {
    subscriptions: { retrieve: async () => sub },
    invoices: { retrieve: async () => invoice },
    prices: {
      list: async () => ({ data: [{ id: "price_gy", lookup_key: "esg_growth_yearly" }] }),
    },
  } as unknown as Stripe;
}

const event = (type: string, object: object, id = `evt_${type}`) =>
  ({ id, type, data: { object } }) as unknown as Stripe.Event;

describe("handleStripeEvent", () => {
  it("saves the plan after checkout and ignores the same event twice", async () => {
    const { store, subs } = memoryStore();
    const deps = { stripe: fakeStripe(), store, seller };
    const e = event("checkout.session.completed", {
      mode: "subscription",
      subscription: "sub_test_1",
      client_reference_id: "org-1",
    });
    expect(await handleStripeEvent(e, deps)).toBe("handled");
    expect(subs.get("org-1")).toMatchObject({
      plan: "growth",
      interval: "year",
      status: "active",
      stripe_customer_id: "cus_test_1",
      current_period_end: "2027-12-12T22:30:00.000Z",
    });
    expect(await handleStripeEvent(e, deps)).toBe("duplicate");
  });

  it("follows cancellation from Stripe's current state", async () => {
    const { store, subs } = memoryStore();
    const canceled = stripeSubscription({ status: "canceled", canceled_at: 1_800_000_000 });
    await handleStripeEvent(event("customer.subscription.deleted", { id: "sub_test_1" }), {
      stripe: fakeStripe(canceled),
      store,
      seller,
    });
    expect(subs.get("org-1")?.status).toBe("canceled");
  });

  it("issues one invoice per paid Stripe invoice", async () => {
    const { store, invoices } = memoryStore();
    const deps = { stripe: fakeStripe(), store, seller, now: new Date("2026-12-13T08:00:00Z") };
    await handleStripeEvent(event("invoice.paid", { id: "in_test_1" }, "evt_1"), deps);
    await handleStripeEvent(event("invoice.paid", { id: "in_test_1" }, "evt_2"), deps);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ organization_id: "org-1", vat_treatment: "standard" });
  });

  describe("EU business customers (reverse charge)", () => {
    const euInvoice = stripeInvoice({
      customer_address: {
        line1: "Hauptstr. 1",
        postal_code: "10115",
        city: "Berlin",
        country: "DE",
      },
      customer_tax_ids: [{ type: "eu_vat", value: "DE123456789" }],
      total: 79_000,
      total_taxes: [
        {
          amount: 0,
          taxable_amount: 79_000,
          taxability_reason: "reverse_charge",
          tax_behavior: "exclusive",
          tax_rate_details: null,
          type: "tax_rate_details",
        },
      ],
    });
    const vies =
      (status: ViesResult["status"]) => async (vat: { country: string; number: string }) => {
        expect(vat).toEqual({ country: "DE", number: "123456789" });
        return {
          status,
          checkedAt: "2026-12-13T08:00:01Z",
          requestId: "WAPI1",
          name: null,
          address: null,
        };
      };

    it("records the VIES check on the invoice", async () => {
      const { store, invoices } = memoryStore();
      await handleStripeEvent(event("invoice.paid", { id: "in_eu" }), {
        stripe: fakeStripe(undefined, euInvoice),
        store,
        seller,
        checkVat: vies("valid"),
      });
      expect(invoices[0]?.buyer.vies).toEqual({
        checkedAt: "2026-12-13T08:00:01Z",
        requestId: "WAPI1",
      });
    });

    it("does not issue with an invalid VAT number, and retries while VIES is down", async () => {
      const { store, invoices } = memoryStore();
      const deps = { stripe: fakeStripe(undefined, euInvoice), store, seller };
      await expect(
        handleStripeEvent(event("invoice.paid", { id: "in_eu" }, "evt_a"), {
          ...deps,
          checkVat: vies("invalid"),
        }),
      ).rejects.toThrow(/eu_buyer_vat_invalid/);
      await expect(
        handleStripeEvent(event("invoice.paid", { id: "in_eu" }, "evt_b"), {
          ...deps,
          checkVat: vies("unavailable"),
        }),
      ).rejects.toThrow(/vies_unavailable/);
      expect(invoices).toHaveLength(0);
    });
  });

  it("fails (so Stripe retries) when the seller's details are missing", async () => {
    const { store, events } = memoryStore();
    await expect(
      handleStripeEvent(event("invoice.paid", { id: "in_test_1" }), {
        stripe: fakeStripe(),
        store,
        seller: null,
      }),
    ).rejects.toThrow(/seller_not_configured/);
    expect(events.get("evt_invoice.paid")).toBe(false);
  });

  it("refuses a price that is not in the catalogue", async () => {
    const { store } = memoryStore();
    const odd = stripeSubscription({
      items: {
        data: [{ quantity: 1, current_period_end: 1, price: { id: "p", lookup_key: "x" } }],
      },
    });
    await expect(
      handleStripeEvent(event("customer.subscription.updated", { id: "sub_test_1" }), {
        stripe: fakeStripe(odd),
        store,
        seller,
      }),
    ).rejects.toThrow(/unknown_price/);
  });

  it("works with Stripe's signature check", () => {
    const stripe = new Stripe("sk_test_dummy");
    const payload = JSON.stringify({ id: "evt_sig", object: "event", type: "invoice.paid" });
    const secret = "whsec_test";
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(stripe.webhooks.constructEvent(payload, header, secret).id).toBe("evt_sig");
    expect(() => stripe.webhooks.constructEvent(payload, header, "whsec_other")).toThrow();
  });
});
