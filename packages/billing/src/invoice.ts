// Turns a paid Stripe invoice into the app's own Bulgarian invoice (Bulgarian VAT Act, art. 114):
// seller and buyer details, the date of the tax event, quantity and kind of service, taxable
// amount, VAT rate and amount, and the legal basis when no VAT is charged.
// Numbers are given by the database (public.record_invoice), never here.
import type Stripe from "stripe";
import { priceByLookupKey } from "./plans";

export interface Party {
  name: string;
  eik: string | null;
  vatNo: string | null;
  address: string;
  country: string;
  /** EU buyers under reverse charge: when VIES confirmed the VAT number, and its consultation no. */
  vies?: { checkedAt: string; requestId: string | null } | undefined;
}

export type VatTreatment = "standard" | "reverse_charge" | "outside_scope" | "exempt";

export interface InvoiceLine {
  /** Message key suffix: "subscription.growth.year", "proration", "discount" or "other". */
  code: string;
  /** Stripe's own text, kept only for "other" lines. */
  description?: string | undefined;
  periodFrom: string | null;
  periodTo: string | null;
  quantity: number;
  unitCents: number;
  amountCents: number;
}

export interface InvoiceRecord {
  organization_id: string;
  kind: "invoice";
  issue_date: string;
  tax_event_date: string;
  currency: string;
  seller: Party;
  buyer: Party;
  lines: InvoiceLine[];
  subtotal_cents: number;
  vat_cents: number;
  total_cents: number;
  vat_rate: string | null;
  vat_treatment: VatTreatment;
  payment_method: "card";
  paid_at: string;
  stripe_invoice_id: string;
}

export const EU_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
]);

/** Calendar date in Bulgaria (Europe/Sofia) as YYYY-MM-DD. */
export function sofiaDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatAddress(a: Stripe.Address | null | undefined): string {
  if (!a) return "";
  return [a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(" "), a.state]
    .filter((p) => p && p.trim())
    .join(", ");
}

/** Seller details from the environment; null until all required ones are filled in. */
export function sellerFromEnv(env: Record<string, string | undefined> = process.env): Party | null {
  const name = env.SELLER_NAME?.trim();
  const eik = env.SELLER_EIK?.trim();
  const address = env.SELLER_ADDRESS?.trim();
  if (!name || !eik || !address) return null;
  return {
    name,
    eik,
    vatNo: env.SELLER_VAT_NO?.trim() || null,
    address,
    country: env.SELLER_COUNTRY?.trim() || "BG",
  };
}

export class InvoiceError extends Error {}

export function buildInvoiceRecord(input: {
  invoice: Stripe.Invoice;
  seller: Party;
  organization: { id: string; legal_name: string; eik: string | null; vat_no: string | null };
  /** Stripe price id → lookup key, for naming the plan on each line. */
  lookupKeyByPriceId: ReadonlyMap<string, string>;
  now?: Date;
}): InvoiceRecord {
  const { invoice, seller, organization } = input;
  const now = input.now ?? new Date();
  if (invoice.status !== "paid") throw new InvoiceError(`invoice_not_paid:${invoice.status}`);
  if (!invoice.id) throw new InvoiceError("invoice_without_id");
  const paidAtSec = invoice.status_transitions.paid_at ?? Math.floor(now.getTime() / 1000);
  const paidAt = new Date(paidAtSec * 1000);

  const day = (sec: number) => sofiaDate(new Date(sec * 1000));
  // Stripe periods end at the start of the next period; the invoice shows the last day included
  // (13.12.2026 – 12.12.2027 for a year bought on 13 December).
  const lastDay = (sec: number) => {
    const d = new Date(`${day(sec)}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };

  const lines: InvoiceLine[] = invoice.lines.data.map((l) => {
    const priceRef = l.pricing?.price_details?.price;
    const priceId = typeof priceRef === "string" ? priceRef : priceRef?.id;
    const price = priceByLookupKey(priceId ? input.lookupKeyByPriceId.get(priceId) : undefined);
    const proration = l.parent?.subscription_item_details?.proration === true;
    const quantity = l.quantity ?? 1;
    const code = proration
      ? "proration"
      : price
        ? `subscription.${price.plan}.${price.interval}`
        : "other";
    return {
      code,
      description: code === "other" ? (l.description ?? undefined) : undefined,
      periodFrom: l.period ? day(l.period.start) : null,
      periodTo: l.period ? lastDay(l.period.end) : null,
      quantity,
      unitCents: quantity ? Math.round(l.amount / quantity) : l.amount,
      amountCents: l.amount,
    };
  });

  const taxes = invoice.total_taxes ?? [];
  const vat = taxes.reduce((s, t) => s + t.amount, 0);
  const subtotal = invoice.total - vat;
  const linesSum = lines.reduce((s, l) => s + l.amountCents, 0);
  if (linesSum !== subtotal) {
    // Discounts and credits: one line so the lines still add up to the taxable amount.
    lines.push({
      code: "discount",
      periodFrom: null,
      periodTo: null,
      quantity: 1,
      unitCents: subtotal - linesSum,
      amountCents: subtotal - linesSum,
    });
  }

  const taxIds = invoice.customer_tax_ids ?? [];
  const buyerVat = taxIds.find((t) => t.type === "eu_vat")?.value ?? organization.vat_no ?? null;
  const buyerCountry = (invoice.customer_address?.country ?? "BG").toUpperCase();
  const buyer: Party = {
    name: organization.legal_name,
    eik: organization.eik,
    vatNo: buyerVat,
    address: formatAddress(invoice.customer_address),
    country: buyerCountry,
  };
  if (!buyer.address) throw new InvoiceError("buyer_address_missing");
  // A Bulgarian company is identified on the invoice by its ЕИК (or VAT number).
  if (buyerCountry === "BG" && !buyer.eik && !buyer.vatNo) {
    throw new InvoiceError("buyer_eik_missing");
  }

  let treatment: VatTreatment;
  let rate: string | null = null;
  if (!seller.vatNo) {
    if (vat !== 0) throw new InvoiceError("vat_charged_without_seller_vat_no");
    treatment = "exempt";
  } else if (vat > 0) {
    treatment = "standard";
    const taxable = taxes
      .filter((t) => t.amount > 0)
      .reduce((s, t) => s + (t.taxable_amount ?? 0), 0);
    if (!taxable) throw new InvoiceError("vat_without_taxable_amount");
    rate = (Math.round((vat * 10_000) / taxable) / 100).toFixed(2);
  } else if (taxes.some((t) => t.taxability_reason === "reverse_charge")) {
    treatment = "reverse_charge";
  } else if (buyerCountry !== seller.country && EU_COUNTRIES.has(buyerCountry)) {
    if (!buyerVat) throw new InvoiceError("eu_buyer_without_vat_no");
    treatment = "reverse_charge";
  } else if (!EU_COUNTRIES.has(buyerCountry)) {
    treatment = "outside_scope";
  } else {
    // A Bulgarian buyer with no VAT means something is set up wrong in Stripe Tax: do not issue.
    throw new InvoiceError("domestic_invoice_without_vat");
  }

  return {
    organization_id: organization.id,
    kind: "invoice",
    issue_date: sofiaDate(now),
    tax_event_date: sofiaDate(paidAt),
    currency: invoice.currency.toUpperCase(),
    seller,
    buyer,
    lines,
    subtotal_cents: subtotal,
    vat_cents: vat,
    total_cents: invoice.total,
    vat_rate: rate,
    vat_treatment: treatment,
    payment_method: "card",
    paid_at: paidAt.toISOString(),
    stripe_invoice_id: invoice.id,
  };
}
