"use server";

import { usesCrm } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { isUuid } from "@/lib/crm-core";
import { dbErrorKey } from "@/lib/errors";
import { partnerWorkspaces } from "@/lib/features";
import { isRequestTemplate, reportingYears } from "@/lib/requests-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// The requester's side (bank, partner, buyer): send a request, withdraw it, accept or reject the
// answer. Row-level security and the database functions decide who may do what.

export interface RequestState {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: boolean;
  values?: Record<string, string>;
}

const str = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function typed(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of formData) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active || !usesCrm(active.organizationType) || !partnerWorkspaces()) {
    redirect({ href: "/dashboard", locale });
  }
  return {
    locale,
    userId: user!.id,
    org: active!.organizationId,
    supabase: await createClient(),
  };
}

function refresh(locale: Locale, account?: string) {
  revalidatePath(`/${locale}/requests`);
  revalidatePath(`/${locale}/crm`);
  if (account) revalidatePath(`/${locale}/crm/${account}`);
}

const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());

export async function sendRequest(_prev: RequestState, formData: FormData): Promise<RequestState> {
  const ctx = await context(formData);
  const accountId = str(formData, "accountId");
  if (!isUuid(accountId)) return { error: "generic" };
  const fieldErrors: Record<string, string> = {};
  const template = str(formData, "template");
  if (!isRequestTemplate(template)) fieldErrors.template = "required";
  const year = Number(str(formData, "reportingYear"));
  if (!reportingYears(today()).includes(year)) fieldErrors.reportingYear = "required";
  const due = str(formData, "dueDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) fieldErrors.dueDate = "required";
  else if (due < today()) fieldErrors.dueDate = "requests.dueInPast";
  const message = str(formData, "message");
  if (message.length > 2000) fieldErrors.message = "crm.tooLong";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: typed(formData) };

  const { error } = await ctx.supabase.from("data_requests").insert({
    requester_org_id: ctx.org,
    recipient_account_id: accountId,
    template,
    reporting_year: year,
    due_date: due,
    message: message || null,
    created_by: ctx.userId,
  });
  if (error) return { error: dbErrorKey(error), values: typed(formData) };
  refresh(ctx.locale, accountId);
  return { ok: true };
}

/** Accept, reject (with a reason) or withdraw. */
export async function decideRequest(
  _prev: RequestState,
  formData: FormData,
): Promise<RequestState> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const action = str(formData, "action");
  if (!isUuid(id) || !["accept", "reject", "withdraw"].includes(action)) {
    return { error: "generic" };
  }
  const note = str(formData, "note");
  if (action === "reject" && !note) {
    return { fieldErrors: { note: "requests.reasonRequired" }, values: typed(formData) };
  }
  if (note.length > 1000) return { fieldErrors: { note: "crm.tooLong" }, values: typed(formData) };
  const { error } = await ctx.supabase.rpc("decide_data_request", {
    request: id,
    action,
    note: note || null,
  });
  if (error) return { error: dbErrorKey(error), values: typed(formData) };
  const accountId = str(formData, "accountId");
  refresh(ctx.locale, isUuid(accountId) ? accountId : undefined);
  return { ok: true };
}
