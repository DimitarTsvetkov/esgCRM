import { describe, expect, it } from "vitest";
import { stripeInvoice } from "./fixtures";
import { buildInvoiceRecord, InvoiceError, sellerFromEnv, sofiaDate, type Party } from "./invoice";

const seller: Party = {
  name: "Example Platform OOD",
  eik: "131468980",
  vatNo: "BG131468980",
  address: "Sofia, 1 Example St",
  country: "BG",
};
const organization = { id: "org-1", legal_name: "A Logistics OOD", eik: "175074752", vat_no: null };
const keys = new Map([["price_gy", "esg_growth_yearly"]]);
const now = new Date("2026-12-13T08:00:00Z");
const build = (over: Record<string, unknown> = {}, s: Party = seller) =>
  buildInvoiceRecord({
    invoice: stripeInvoice(over),
    seller: s,
    organization,
    lookupKeyByPriceId: keys,
    now,
  });

describe("buildInvoiceRecord", () => {
  it("makes a Bulgarian invoice with 20% VAT and dates in Sofia time", () => {
    const r = build();
    expect(r).toMatchObject({
      issue_date: "2026-12-13",
      // Paid at 22:30 UTC on 12 Dec = 00:30 on 13 Dec in Sofia.
      tax_event_date: "2026-12-13",
      currency: "EUR",
      subtotal_cents: 79_000,
      vat_cents: 15_800,
      total_cents: 94_800,
      vat_rate: "20.00",
      vat_treatment: "standard",
      stripe_invoice_id: "in_test_1",
    });
    expect(r.lines).toEqual([
      {
        code: "subscription.growth.year",
        description: undefined,
        periodFrom: "2026-12-13",
        periodTo: "2027-12-12",
        quantity: 1,
        unitCents: 79_000,
        amountCents: 79_000,
      },
    ]);
    expect(r.buyer).toEqual({
      name: "A Logistics OOD",
      eik: "175074752",
      vatNo: null,
      address: "ul. Rakovski 1, 1000 Sofia",
      country: "BG",
    });
  });

  it("uses reverse charge for an EU business with a VAT number", () => {
    const r = build({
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
    expect(r).toMatchObject({ vat_treatment: "reverse_charge", vat_rate: null, vat_cents: 0 });
    expect(r.buyer.vatNo).toBe("DE123456789");
  });

  it("marks a buyer outside the EU as outside the scope of Bulgarian VAT", () => {
    const r = build({
      customer_address: {
        line1: "1 Main St",
        postal_code: "10001",
        city: "New York",
        country: "US",
      },
      total: 79_000,
      total_taxes: [],
    });
    expect(r.vat_treatment).toBe("outside_scope");
  });

  it("refuses a Bulgarian invoice without VAT, or one with no buyer address", () => {
    expect(() => build({ total: 79_000, total_taxes: [] })).toThrow(InvoiceError);
    expect(() => build({ customer_address: null })).toThrow(/buyer_address_missing/);
    expect(() => build({ status: "open" })).toThrow(/invoice_not_paid/);
    expect(() =>
      buildInvoiceRecord({
        invoice: stripeInvoice(),
        seller,
        organization: { ...organization, eik: null },
        lookupKeyByPriceId: keys,
        now,
      }),
    ).toThrow(/buyer_eik_missing/);
  });

  it("adds a discount line so the lines add up to the taxable amount", () => {
    const r = build({
      total: 85_320,
      total_taxes: [
        {
          amount: 14_220,
          taxable_amount: 71_100,
          taxability_reason: "standard_rated",
          tax_behavior: "exclusive",
          tax_rate_details: null,
          type: "tax_rate_details",
        },
      ],
    });
    expect(r.lines.at(-1)).toMatchObject({ code: "discount", amountCents: -7_900 });
    expect(r.lines.reduce((s, l) => s + l.amountCents, 0)).toBe(r.subtotal_cents);
  });

  it("issues without VAT when the seller is not VAT-registered", () => {
    const r = build({ total: 79_000, total_taxes: [] }, { ...seller, vatNo: null });
    expect(r.vat_treatment).toBe("exempt");
  });
});

describe("seller and dates", () => {
  it("needs name, ЕИК and address", () => {
    expect(sellerFromEnv({ SELLER_NAME: "X" })).toBeNull();
    expect(
      sellerFromEnv({ SELLER_NAME: "X OOD", SELLER_EIK: "131468980", SELLER_ADDRESS: "Sofia" }),
    ).toEqual({ name: "X OOD", eik: "131468980", vatNo: null, address: "Sofia", country: "BG" });
  });
  it("uses the Bulgarian calendar day", () => {
    expect(sofiaDate(new Date("2026-06-30T21:30:00Z"))).toBe("2026-07-01");
  });
});
