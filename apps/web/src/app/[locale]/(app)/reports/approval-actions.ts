"use server";

import { can, type Action } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { approvalContent } from "@/lib/approvals-core";
import { DRAFT_ISSUE } from "@/lib/approvals";
import { preparePassport } from "@/lib/passport";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { prepareVsme } from "@/lib/vsme";

// Sign-off before issuing (step 2.9). The database decides who may do what
// (request/decide/withdraw_report_approval); these actions validate input and map errors.

type Kind = "esg_passport" | "vsme_basic";
const ERRORS: Record<string, string> = {
  approval_own_request: "own",
  approval_closed: "closed",
  reason_required: "reason",
  not_allowed: "notAllowed",
};

function readForm(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const kind: Kind = formData.get("kind") === "vsme_basic" ? "vsme_basic" : "esg_passport";
  const year = Number(formData.get("year"));
  const note = String(formData.get("note") ?? "").trim();
  const back = kind === "vsme_basic" ? "/reports/vsme" : "/reports";
  const validYear = Number.isInteger(year) && year >= 2010 && year <= 2100;
  return { locale, kind, year: validYear ? year : null, note, back };
}

async function member(locale: Locale, back: string, action: Action) {
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  if (!can(active!.role, action)) redirect({ href: back, locale });
  return active!.organizationId;
}

function done(locale: Locale, back: string, year: number | null, outcome: string): never {
  revalidatePath(`/${locale}${back}`);
  const y = year ? `year=${year}&` : "";
  redirect({ href: `${back}?${y}${outcome}#approval`, locale });
  throw new Error("unreachable");
}

function failed(error: { message: string } | null): string | null {
  if (!error) return null;
  const key = Object.keys(ERRORS).find((k) => error.message.includes(k));
  if (!key) console.error("approval action failed", error.message);
  return `approvalError=${key ? ERRORS[key] : "failed"}`;
}

/** Sends the report as it would be issued now to the approvers. */
export async function requestApprovalAction(formData: FormData): Promise<void> {
  const { locale, kind, year, note, back } = readForm(formData);
  const orgId = await member(locale, back, "reports.requestApproval");
  if (!year || note.length > 1000) done(locale, back, year, "approvalError=failed");
  const supabase = await createClient();
  const prepared =
    kind === "vsme_basic"
      ? await prepareVsme(supabase, orgId, year!)
      : await preparePassport(supabase, orgId, year!);
  if (!prepared) done(locale, back, year, "approvalError=notReady");
  const { error } = await supabase.rpc("request_report_approval", {
    org: orgId,
    report_kind: kind,
    p_from: `${year}-01-01`,
    content: approvalContent(prepared!.build(DRAFT_ISSUE)),
    note: note || null,
  });
  done(locale, back, year, failed(error) ?? "approval=requested");
}

/** Approves or sends back a pending request. Sending back needs a reason. */
export async function decideApprovalAction(formData: FormData): Promise<void> {
  const { locale, year, note, back } = readForm(formData);
  await member(locale, back, "reports.approve");
  const approve = formData.get("decision") === "approve";
  if (!approve && note.length < 3) done(locale, back, year, "approvalError=reason");
  if (note.length > 1000) done(locale, back, year, "approvalError=failed");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_report_approval", {
    approval: String(formData.get("approvalId") ?? ""),
    approve,
    note: note || null,
  });
  done(locale, back, year, failed(error) ?? `approval=${approve ? "approved" : "rejected"}`);
}

/** Takes back an open request (the requester, or an owner or admin). */
export async function withdrawApprovalAction(formData: FormData): Promise<void> {
  const { locale, year, back } = readForm(formData);
  await member(locale, back, "org.view");
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_report_approval", {
    approval: String(formData.get("approvalId") ?? ""),
  });
  done(locale, back, year, failed(error) ?? "approval=withdrawn");
}
