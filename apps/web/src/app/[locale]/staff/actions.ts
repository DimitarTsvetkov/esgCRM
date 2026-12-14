"use server";

import { canStaff, type StaffAction } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getMemberships, getStaffRole, getUser, setActiveOrganization } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Staff console actions. The database functions (staff_*) decide who may do what and log it;
// these only validate input, map errors and send the user back with an outcome.

const ERRORS = [
  "not_allowed",
  "reason_required",
  "access_open",
  "access_closed",
  "approval_own_request",
  "user_not_found",
  "last_platform_owner",
  "not_found",
] as const;

function localeOf(formData: FormData): Locale {
  return (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
}

async function staff(formData: FormData, action: StaffAction) {
  const locale = localeOf(formData);
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const role = await getStaffRole(user!.id);
  if (!canStaff(role, action)) redirect({ href: "/staff?error=not_allowed", locale });
  return { locale, supabase: await createClient() };
}

function back(
  locale: Locale,
  path: string,
  error: { message: string } | null,
  done: string,
): never {
  revalidatePath(`/${locale}${path}`);
  const key = error ? (ERRORS.find((e) => error.message.includes(e)) ?? "failed") : null;
  if (error && key === "failed") console.error("staff action failed", error.message);
  redirect({ href: `${path}?${key ? `error=${key}` : `done=${done}`}`, locale });
  throw new Error("unreachable");
}

const uuid = (v: FormDataEntryValue | null) => z.string().uuid().parse(v);
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export async function addNoteAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "orgs.note");
  const org = uuid(formData.get("orgId"));
  const { error } = await supabase.rpc("staff_add_note", { org, body: text(formData.get("body")) });
  back(locale, `/staff/orgs/${org}`, error, "note");
}

export async function setSuspensionAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "orgs.suspend");
  const org = uuid(formData.get("orgId"));
  const suspend = formData.get("suspend") === "1";
  const { error } = await supabase.rpc("staff_set_suspension", {
    org,
    suspend,
    reason: text(formData.get("reason")) || null,
  });
  back(locale, `/staff/orgs/${org}`, error, suspend ? "suspended" : "restored");
}

export async function requestAccessAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "access.request");
  const org = uuid(formData.get("orgId"));
  const { error } = await supabase.rpc("staff_request_access", {
    org,
    reason: text(formData.get("reason")),
  });
  back(locale, `/staff/orgs/${org}`, error, "requested");
}

export async function requestBreakGlassAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "breakGlass.request");
  const org = uuid(formData.get("orgId"));
  const { error } = await supabase.rpc("staff_request_break_glass", {
    org,
    reason: text(formData.get("reason")),
  });
  back(locale, `/staff/orgs/${org}`, error, "breakGlassRequested");
}

export async function approveBreakGlassAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "breakGlass.approve");
  const org = uuid(formData.get("orgId"));
  const { error } = await supabase.rpc("staff_approve_break_glass", {
    access: uuid(formData.get("accessId")),
  });
  back(locale, `/staff/orgs/${org}`, error, "breakGlassApproved");
}

/** Ends access from the staff side (the holder, or a platform owner or admin). */
export async function endAccessAction(formData: FormData) {
  const locale = localeOf(formData);
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const org = uuid(formData.get("orgId"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_support_access", {
    access: uuid(formData.get("accessId")),
  });
  back(locale, `/staff/orgs/${org}`, error, "ended");
}

/** Opens a company the staff member has access to, read-only, in the normal app. */
export async function openCompanyAction(formData: FormData) {
  const locale = localeOf(formData);
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const org = uuid(formData.get("orgId"));
  const visit = (await getMemberships(user!.id)).find((m) => m.organizationId === org && m.support);
  if (!visit) redirect({ href: `/staff/orgs/${org}?error=access_closed`, locale });
  await setActiveOrganization(org);
  redirect({ href: "/dashboard", locale });
}

export async function setStaffRoleAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "staff.manage");
  const role = z
    .enum(["platform_owner", "platform_admin", "support_agent", "data_steward", "support_readonly"])
    .safeParse(formData.get("role"));
  if (!role.success) back(locale, "/staff/team", { message: "failed" }, "");
  const { error } = await supabase.rpc("staff_set_role", {
    person_email: text(formData.get("email")),
    new_role: role.data!,
  });
  back(locale, "/staff/team", error, "saved");
}

export async function removeStaffAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "staff.manage");
  const { error } = await supabase.rpc("staff_remove", { person: uuid(formData.get("userId")) });
  back(locale, "/staff/team", error, "removed");
}

export async function setFeedbackHandledAction(formData: FormData) {
  const { locale, supabase } = await staff(formData, "feedback.handle");
  const id = uuid(formData.get("feedbackId"));
  const handled = formData.get("handled") === "1";
  const { error } = await supabase.rpc("staff_set_feedback_handled", { feedback_id: id, handled });
  back(locale, "/staff/feedback", error, handled ? "handled" : "reopened");
}
