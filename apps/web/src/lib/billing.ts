import "server-only";
import {
  accessState,
  currentLimits,
  subscriptionFromRow,
  trialDaysLeft,
  type AccessState,
  type InvoiceRecord,
  type SubscriptionState,
} from "@esg/billing";
import type { BillingStore, SubscriptionPatch } from "@esg/billing/webhook";
import type { createAdminClient } from "./supabase/admin";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Admin = ReturnType<typeof createAdminClient>;

const SUB_COLUMNS =
  "plan, status, interval, trial_ends_at, current_period_end, cancel_at_period_end, stripe_subscription_id";

export interface BillingSummary {
  subscription: SubscriptionState | null;
  interval: "month" | "year" | null;
  access: AccessState;
  trialDaysLeft: number;
  membersUsed: number;
  membersLimit: number;
}

/** The plan as the signed-in member sees it (RLS: members of the organisation). */
export async function loadSubscription(
  supabase: Supabase,
  orgId: string,
): Promise<{ subscription: SubscriptionState | null; interval: "month" | "year" | null }> {
  const { data } = await supabase
    .from("subscriptions")
    .select(SUB_COLUMNS)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!data) return { subscription: null, interval: null };
  return {
    subscription: subscriptionFromRow(data),
    interval: (data.interval as "month" | "year" | null) ?? null,
  };
}

export async function billingSummary(supabase: Supabase, orgId: string): Promise<BillingSummary> {
  const now = new Date();
  const [{ subscription, interval }, members, invites] = await Promise.all([
    loadSubscription(supabase, orgId),
    supabase
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "active"),
    supabase
      .from("invitations")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", now.toISOString()),
  ]);
  return {
    subscription,
    interval,
    access: accessState(subscription, now),
    trialDaysLeft: trialDaysLeft(subscription, now),
    membersUsed: (members.count ?? 0) + (invites.count ?? 0),
    membersLimit: currentLimits(subscription, now).members,
  };
}

export interface InvoiceRow {
  id: string;
  number: string;
  kind: "invoice" | "credit_note";
  issue_date: string;
  total_cents: number;
  currency: string;
}

/** Invoices of the organisation, newest first (RLS: owners only). */
export async function listInvoices(supabase: Supabase, orgId: string): Promise<InvoiceRow[]> {
  const { data } = await supabase
    .from("invoices")
    .select("id, number, kind, issue_date, total_cents, currency")
    .eq("organization_id", orgId)
    .order("number", { ascending: false })
    .range(0, 199);
  return (data ?? []) as InvoiceRow[];
}

/** The webhook's view of the database, with the service role. */
export function supabaseBillingStore(admin: Admin): BillingStore {
  return {
    async claimEvent(id, type) {
      const { error } = await admin.from("stripe_events").insert({ id, type });
      if (!error) return true;
      if (error.code !== "23505") throw error;
      const { data } = await admin
        .from("stripe_events")
        .select("processed_at")
        .eq("id", id)
        .single();
      return !data?.processed_at;
    },
    async markProcessed(id) {
      const { error } = await admin
        .from("stripe_events")
        .update({ processed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    async orgByCustomer(customerId) {
      const { data } = await admin
        .from("subscriptions")
        .select("organization_id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle();
      return (data?.organization_id as string | undefined) ?? null;
    },
    async organization(orgId) {
      const { data } = await admin
        .from("organizations")
        .select("id, legal_name, eik, vat_no")
        .eq("id", orgId)
        .maybeSingle();
      return data as {
        id: string;
        legal_name: string;
        eik: string | null;
        vat_no: string | null;
      } | null;
    },
    async saveSubscription(orgId, patch: SubscriptionPatch) {
      const { error } = await admin
        .from("subscriptions")
        .upsert({ organization_id: orgId, ...patch }, { onConflict: "organization_id" });
      if (error) throw error;
    },
    async recordInvoice(record: InvoiceRecord) {
      const { data, error } = await admin.rpc("record_invoice", { invoice: record }).single();
      if (error) throw error;
      const row = data as { number: string; created: boolean };
      return { number: row.number, created: row.created };
    },
  };
}
