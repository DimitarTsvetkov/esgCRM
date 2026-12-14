// Handles Stripe webhook events. Each event is claimed once (stripe_events); the handlers fetch
// the latest object from Stripe instead of trusting the event body, so events that arrive late
// or out of order cannot roll a subscription back.
import type Stripe from "stripe";
import { buildInvoiceRecord, InvoiceError, type InvoiceRecord, type Party } from "./invoice";
import { splitVatNumber, type ViesResult } from "./vies";
import { priceByLookupKey } from "./plans";
import type { SubscriptionStatus } from "./access";
import { lookupKeysByPriceId } from "./stripe";

export interface SubscriptionPatch {
  plan: "starter" | "growth";
  status: SubscriptionStatus;
  interval: "month" | "year";
  seats: number;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  stripe_price_id: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  canceled_at: string | null;
}

export interface BillingStore {
  /** True when the event should be handled (new, or an earlier attempt did not finish). */
  claimEvent(id: string, type: string): Promise<boolean>;
  markProcessed(id: string): Promise<void>;
  orgByCustomer(customerId: string): Promise<string | null>;
  organization(
    orgId: string,
  ): Promise<{ id: string; legal_name: string; eik: string | null; vat_no: string | null } | null>;
  saveSubscription(orgId: string, patch: SubscriptionPatch): Promise<void>;
  recordInvoice(record: InvoiceRecord): Promise<{ number: string; created: boolean }>;
}

export interface WebhookDeps {
  stripe: Stripe;
  store: BillingStore;
  seller: Party | null;
  now?: Date;
  /** Checks an EU VAT number in VIES before a reverse-charge invoice. Left out: no check. */
  checkVat?: (vat: { country: string; number: string }) => Promise<ViesResult>;
}

export type HandleResult = "handled" | "duplicate" | "ignored";

const iso = (sec: number | null | undefined) => (sec ? new Date(sec * 1000).toISOString() : null);
const idOf = (ref: string | { id: string } | null | undefined) =>
  typeof ref === "string" ? ref : (ref?.id ?? null);

export function subscriptionPatch(sub: Stripe.Subscription): SubscriptionPatch {
  const item = sub.items.data[0];
  if (!item) throw new Error("subscription_without_items");
  const price = priceByLookupKey(item.price.lookup_key);
  if (!price) throw new Error(`unknown_price:${item.price.id}`);
  const customerId = idOf(sub.customer);
  if (!customerId) throw new Error("subscription_without_customer");
  return {
    plan: price.plan,
    status: sub.status as SubscriptionStatus,
    interval: price.interval,
    seats: item.quantity ?? 1,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    stripe_price_id: item.price.id,
    trial_ends_at: iso(sub.trial_end),
    current_period_end: iso(item.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    canceled_at: iso(sub.canceled_at),
  };
}

async function orgFor(
  store: BillingStore,
  metadataOrg: string | null | undefined,
  customerId: string | null,
): Promise<string> {
  const byCustomer = customerId ? await store.orgByCustomer(customerId) : null;
  const orgId = byCustomer ?? metadataOrg ?? null;
  if (!orgId) throw new Error(`organization_not_found:${customerId ?? "no-customer"}`);
  return orgId;
}

async function syncSubscription(deps: WebhookDeps, subscriptionId: string, metadataOrg?: string) {
  const sub = await deps.stripe.subscriptions.retrieve(subscriptionId);
  const patch = subscriptionPatch(sub);
  const orgId = await orgFor(
    deps.store,
    metadataOrg ?? sub.metadata?.organization_id,
    patch.stripe_customer_id,
  );
  await deps.store.saveSubscription(orgId, patch);
}

async function issueInvoice(deps: WebhookDeps, invoiceId: string) {
  if (!deps.seller) throw new Error("seller_not_configured");
  const invoice = await deps.stripe.invoices.retrieve(invoiceId);
  if (invoice.total <= 0) return; // nothing was charged (e.g. a €0 trial invoice)
  const customerId = idOf(invoice.customer);
  const orgId = await orgFor(
    deps.store,
    invoice.parent?.subscription_details?.metadata?.organization_id,
    customerId,
  );
  const organization = await deps.store.organization(orgId);
  if (!organization) throw new Error(`organization_missing:${orgId}`);
  const record = buildInvoiceRecord({
    invoice,
    seller: deps.seller,
    organization,
    lookupKeyByPriceId: await lookupKeysByPriceId(deps.stripe),
    ...(deps.now ? { now: deps.now } : {}),
  });
  if (record.vat_treatment === "reverse_charge" && deps.checkVat) {
    // Reverse charge needs a valid EU VAT number (ЗДДС чл. 21, ал. 2). An invalid one stops the
    // invoice for a person to sort out; VIES being down makes Stripe retry the event later.
    const vat = record.buyer.vatNo
      ? splitVatNumber(record.buyer.vatNo, record.buyer.country)
      : null;
    if (!vat) throw new InvoiceError("eu_buyer_vat_invalid");
    const check = await deps.checkVat(vat);
    if (check.status === "invalid") throw new InvoiceError("eu_buyer_vat_invalid");
    if (check.status === "unavailable") throw new Error(`vies_unavailable:${check.error ?? ""}`);
    record.buyer = {
      ...record.buyer,
      vies: { checkedAt: check.checkedAt, requestId: check.requestId },
    };
  }
  await deps.store.recordInvoice(record);
}

export async function handleStripeEvent(
  event: Stripe.Event,
  deps: WebhookDeps,
): Promise<HandleResult> {
  if (!(await deps.store.claimEvent(event.id, event.type))) return "duplicate";
  let result: HandleResult = "handled";
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      const subId = idOf(s.subscription);
      if (s.mode !== "subscription" || !subId) {
        result = "ignored";
        break;
      }
      await syncSubscription(deps, subId, s.client_reference_id ?? s.metadata?.organization_id);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await syncSubscription(deps, event.data.object.id);
      break;
    case "invoice.paid":
      if (!event.data.object.id) throw new Error("invoice_without_id");
      await issueInvoice(deps, event.data.object.id);
      break;
    default:
      result = "ignored";
  }
  await deps.store.markProcessed(event.id);
  return result;
}

/** The events to subscribe the webhook endpoint to. */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
] as const;
