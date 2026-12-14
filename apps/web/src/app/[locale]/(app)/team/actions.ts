"use server";

import { isRole, isSection, SECTIONS } from "@esg/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { emailConfigured, sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/env";
import { inviteEmail } from "@/lib/notifications-core";
import { getUser } from "@/lib/session";
import { dbErrorKey } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "@/i18n/navigation";

export interface InviteState {
  error?: string;
  link?: string;
  email?: string;
  /** Whether the invitation also went out by email. */
  emailed?: boolean;
}

// Permission checks happen in the database (RLS and the invitation functions).
// These actions only validate input and translate errors.

export async function createInvitation(_: InviteState, formData: FormData): Promise<InviteState> {
  const parsed = z
    .object({
      organizationId: z.string().uuid(),
      email: z.string().trim().toLowerCase().email(),
      role: z.enum(["admin", "approver", "operator", "contributor", "viewer"]),
      locale: z.enum(["bg", "en"]),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalidEmail" };
  const { organizationId, email, role, locale } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invitation", {
    org: organizationId,
    invitee_email: email,
    invitee_role: role,
  });
  if (error || typeof data !== "string") return { error: dbErrorKey(error) };
  revalidatePath(`/${locale}/team`);
  const link = `${siteUrl()}/${locale}/invite/${data}`;
  const emailed = await emailInvitation(supabase, { organizationId, email, role, locale, link });
  return { link, email, emailed };
}

/** Emails the invitation in the inviter's language. The link is shown either way. */
async function emailInvitation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { organizationId: string; email: string; role: string; locale: "bg" | "en"; link: string },
): Promise<boolean> {
  if (!emailConfigured()) return false;
  const [{ data: org }, user] = await Promise.all([
    supabase
      .from("organizations")
      .select("legal_name")
      .eq("id", input.organizationId)
      .maybeSingle(),
    getUser(),
  ]);
  const inviter = (user?.user_metadata?.full_name as string | undefined) ?? null;
  const result = await sendEmail(
    input.email,
    inviteEmail({
      locale: input.locale,
      organizationName: (org?.legal_name as string | undefined) ?? "",
      inviterName: inviter,
      role: input.role,
      link: input.link,
    }),
  );
  return result === "sent";
}

export async function revokeInvitation(formData: FormData): Promise<void> {
  const id = z.string().uuid().parse(formData.get("invitationId"));
  const supabase = await createClient();
  await supabase.from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/[locale]/team", "page");
}

export interface MemberState {
  error?: string;
}

export async function changeRole(_: MemberState, formData: FormData): Promise<MemberState> {
  const id = z.string().uuid().safeParse(formData.get("membershipId"));
  const role = formData.get("role");
  if (!id.success || !isRole(role) || role === "owner") return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .update({ role })
    .eq("id", id.data)
    .select("id");
  if (error) return { error: dbErrorKey(error) };
  if (!data?.length) return { error: "team.notAllowed" };
  revalidatePath("/[locale]/team", "page");
  return {};
}

export async function removeMember(_: MemberState, formData: FormData): Promise<MemberState> {
  const id = z.string().uuid().safeParse(formData.get("membershipId"));
  if (!id.success) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error) return { error: dbErrorKey(error) };
  if (!data?.length) return { error: "team.notAllowed" };
  revalidatePath("/[locale]/team", "page");
  return {};
}

export interface SectionsState {
  error?: string;
  saved?: boolean;
}

/** Sets which sections a contributor works in: adds the ticked ones, removes the rest. */
export async function setSections(_: SectionsState, formData: FormData): Promise<SectionsState> {
  const parsed = z
    .object({ organizationId: z.string().uuid(), membershipId: z.string().uuid() })
    .safeParse({
      organizationId: formData.get("organizationId"),
      membershipId: formData.get("membershipId"),
    });
  if (!parsed.success) return { error: "generic" };
  const { organizationId, membershipId } = parsed.data;
  const wanted = new Set(formData.getAll("section").filter(isSection));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "generic" };

  const { data: current, error: readError } = await supabase
    .from("section_assignments")
    .select("section")
    .eq("membership_id", membershipId);
  if (readError) return { error: dbErrorKey(readError) };
  const have = new Set((current ?? []).map((r) => r.section as string));

  const toRemove = SECTIONS.filter((s) => have.has(s) && !wanted.has(s));
  const toAdd = SECTIONS.filter((s) => wanted.has(s) && !have.has(s));
  if (toRemove.length) {
    const { data, error } = await supabase
      .from("section_assignments")
      .delete()
      .eq("membership_id", membershipId)
      .in("section", toRemove)
      .select("id");
    if (error) return { error: dbErrorKey(error) };
    if ((data?.length ?? 0) !== toRemove.length) return { error: "team.notAllowed" };
  }
  if (toAdd.length) {
    const { error } = await supabase.from("section_assignments").insert(
      toAdd.map((section) => ({
        organization_id: organizationId,
        membership_id: membershipId,
        section,
        assigned_by: user.id,
      })),
    );
    if (error) return { error: dbErrorKey(error) };
  }
  revalidatePath("/[locale]/team", "page");
  return { saved: true };
}

/** Switches "a second person approves reports before they are issued" on or off (owner/admin). */
export async function setRequireApproval(formData: FormData): Promise<void> {
  const parsed = z
    .object({ organizationId: z.string().uuid(), locale: z.enum(["bg", "en"]) })
    .safeParse({ organizationId: formData.get("organizationId"), locale: formData.get("locale") });
  if (!parsed.success) return;
  const { organizationId, locale } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({ require_approval: formData.get("requireApproval") === "on" })
    .eq("id", organizationId)
    .select("id");
  revalidatePath(`/${locale}/team`);
  const outcome = error || !data?.length ? "approvalError=1" : "approvalSaved=1";
  redirect({ href: `/team?${outcome}#approval`, locale });
}

/** The company's owner or admin allows our support team read access for 15, 30 or 60 minutes. */
export async function decideSupportAccess(formData: FormData): Promise<void> {
  const parsed = z
    .object({
      accessId: z.string().uuid(),
      locale: z.enum(["bg", "en"]),
      decision: z.enum(["allow", "decline"]),
      minutes: z.coerce.number().int().optional(),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { accessId, locale, decision, minutes } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_support_access", {
    access: accessId,
    approve: decision === "allow",
    minutes: minutes ?? 30,
  });
  revalidatePath(`/${locale}/team`);
  const outcome = error
    ? "supportError=1"
    : `support=${decision === "allow" ? "allowed" : "declined"}`;
  redirect({ href: `/team?${outcome}#support`, locale });
}

export async function endSupportAccess(formData: FormData): Promise<void> {
  const parsed = z
    .object({ accessId: z.string().uuid(), locale: z.enum(["bg", "en"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { accessId, locale } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_support_access", { access: accessId });
  revalidatePath(`/${locale}/team`);
  redirect({ href: `/team?${error ? "supportError=1" : "support=ended"}#support`, locale });
}
