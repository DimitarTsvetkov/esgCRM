"use server";

import { can, usesCrm } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { validateEik } from "@esg/validation";
import { isSelectableNace } from "@esg/validation/nace";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { isUuid, normaliseWebsite, parseTags } from "@/lib/crm-core";
import { dbErrorKey } from "@/lib/errors";
import { partnerWorkspaces } from "@/lib/features";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Row-level security decides who may change what (private.crm_access). These actions validate
// input, write, and send the user back to the page.

export interface CrmState {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: boolean;
  /** What the user typed, sent back on an error so the form keeps it (React resets forms). */
  values?: Record<string, string>;
}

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
    role: active!.role,
    supabase: await createClient(),
  };
}

const str = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const orNull = (v: string) => (v === "" ? null : v);

function crmError(error: { message?: string; code?: string } | null): string {
  if (!error) return "generic";
  if (error.code === "23505" && error.message?.includes("crm_accounts_eik_key")) {
    return "crm.duplicateEik";
  }
  if (error.code === "42501" || error.message?.includes("row-level security")) {
    return "team.notAllowed";
  }
  return dbErrorKey(error);
}

function refresh(locale: Locale, account?: string) {
  revalidatePath(`/${locale}/crm`);
  revalidatePath(`/${locale}/tasks`);
  if (account) revalidatePath(`/${locale}/crm/${account}`);
}

// ── Companies ────────────────────────────────────────────────────────────────

const SIZE_BANDS = ["micro", "small", "medium", "large"] as const;

function readAccount(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const name = str(formData, "name");
  if (!name) fieldErrors.name = "required";
  else if (name.length > 200) fieldErrors.name = "crm.tooLong";

  let eik: string | null = null;
  const eikInput = str(formData, "eik");
  if (eikInput) {
    const r = validateEik(eikInput);
    if (r.valid) eik = r.eik;
    else fieldErrors.eik = r.reason === "format" ? "crm.eikFormat" : "crm.eikChecksum";
  }

  const naceInput = str(formData, "naceCode").split(" ")[0] ?? "";
  const naceCode = naceInput === "" ? null : naceInput;
  if (naceCode && !isSelectableNace(naceCode)) fieldErrors.naceCode = "crm.naceInvalid";

  const sizeInput = str(formData, "sizeBand");
  const sizeBand = (SIZE_BANDS as readonly string[]).includes(sizeInput) ? sizeInput : null;

  const websiteInput = str(formData, "website");
  const website = normaliseWebsite(websiteInput);
  if (websiteInput && !website) fieldErrors.website = "crm.websiteInvalid";

  const stage = str(formData, "stageId");
  const manager = str(formData, "managerId");
  return {
    fieldErrors,
    values: {
      name,
      eik,
      nace_code: naceCode,
      size_band: sizeBand,
      city: orNull(str(formData, "city").slice(0, 100)),
      website,
      stage_id: isUuid(stage) ? stage : null,
      relationship_manager_id: isUuid(manager) ? manager : null,
      tags: parseTags(str(formData, "tags")),
    },
  };
}

export async function createAccount(_prev: CrmState, formData: FormData): Promise<CrmState> {
  const ctx = await context(formData);
  const { fieldErrors, values } = readAccount(formData);
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: typed(formData) };
  const { data, error } = await ctx.supabase
    .from("crm_accounts")
    .insert({ ...values, owner_org_id: ctx.org, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) {
    const key = crmError(error);
    return key === "crm.duplicateEik"
      ? { fieldErrors: { eik: key }, values: typed(formData) }
      : { error: key, values: typed(formData) };
  }
  refresh(ctx.locale);
  redirect({ href: `/crm/${data.id}`, locale: ctx.locale });
  return {};
}

export async function updateAccount(_prev: CrmState, formData: FormData): Promise<CrmState> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  if (!isUuid(id)) return { error: "generic" };
  const { fieldErrors, values } = readAccount(formData);
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: typed(formData) };
  const { error } = await ctx.supabase
    .from("crm_accounts")
    .update(values)
    .eq("id", id)
    .eq("owner_org_id", ctx.org)
    .select("id")
    .single();
  if (error) {
    const key = crmError(error);
    return key === "crm.duplicateEik"
      ? { fieldErrors: { eik: key }, values: typed(formData) }
      : { error: key, values: typed(formData) };
  }
  refresh(ctx.locale, id);
  return { ok: true };
}

/** Moves a company to another stage (from the board or the company page). */
export async function setStage(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const stage = str(formData, "stageId");
  if (!isUuid(id)) return;
  await ctx.supabase
    .from("crm_accounts")
    .update({ stage_id: isUuid(stage) ? stage : null })
    .eq("id", id)
    .eq("owner_org_id", ctx.org);
  refresh(ctx.locale, id);
}

export async function setArchived(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  if (!isUuid(id)) return;
  const archive = str(formData, "archive") === "1";
  await ctx.supabase
    .from("crm_accounts")
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("owner_org_id", ctx.org);
  refresh(ctx.locale, id);
}

export async function deleteAccount(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  if (!isUuid(id) || !can(ctx.role, "crm.delete")) return;
  if (str(formData, "confirm") !== "1") return;
  await ctx.supabase.from("crm_accounts").delete().eq("id", id).eq("owner_org_id", ctx.org);
  refresh(ctx.locale);
  redirect({ href: "/crm", locale: ctx.locale });
}

// ── Contacts ─────────────────────────────────────────────────────────────────

const email = z.union([z.literal(""), z.email().max(254)]);

export async function saveContact(_prev: CrmState, formData: FormData): Promise<CrmState> {
  const ctx = await context(formData);
  const account = str(formData, "accountId");
  const id = str(formData, "id");
  if (!isUuid(account)) return { error: "generic" };
  const fieldErrors: Record<string, string> = {};
  const fullName = str(formData, "fullName");
  if (!fullName) fieldErrors.fullName = "required";
  else if (fullName.length > 200) fieldErrors.fullName = "crm.tooLong";
  const mail = str(formData, "email").toLowerCase();
  if (!email.safeParse(mail).success) fieldErrors.email = "invalidEmail";
  const phone = str(formData, "phone");
  if (phone && !/^\+?[\d\s()/-]{6,20}$/.test(phone)) fieldErrors.phone = "crm.phoneInvalid";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: typed(formData) };
  const values = {
    full_name: fullName,
    email: orNull(mail),
    phone: orNull(phone),
    role: orNull(str(formData, "role").slice(0, 100)),
    locale: str(formData, "contactLocale") === "en" ? "en" : "bg",
  };
  const { error } = isUuid(id)
    ? await ctx.supabase
        .from("crm_contacts")
        .update(values)
        .eq("id", id)
        .eq("owner_org_id", ctx.org)
        .select("id")
        .single()
    : await ctx.supabase
        .from("crm_contacts")
        .insert({ ...values, owner_org_id: ctx.org, account_id: account, created_by: ctx.userId })
        .select("id")
        .single();
  if (error) return { error: crmError(error), values: typed(formData) };
  refresh(ctx.locale, account);
  return { ok: true };
}

export async function deleteContact(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const account = str(formData, "accountId");
  if (!isUuid(id)) return;
  await ctx.supabase.from("crm_contacts").delete().eq("id", id).eq("owner_org_id", ctx.org);
  refresh(ctx.locale, isUuid(account) ? account : undefined);
}

// ── Tasks ────────────────────────────────────────────────────────────────────

export async function addTask(_prev: CrmState, formData: FormData): Promise<CrmState> {
  const ctx = await context(formData);
  const account = str(formData, "accountId");
  const title = str(formData, "title");
  const fieldErrors: Record<string, string> = {};
  if (!title) fieldErrors.title = "required";
  else if (title.length > 300) fieldErrors.title = "crm.tooLong";
  const due = str(formData, "dueDate");
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) fieldErrors.dueDate = "crm.dateInvalid";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: typed(formData) };
  const assignee = str(formData, "assigneeId");
  const contact = str(formData, "contactId");
  const related = isUuid(contact)
    ? { related_type: "crm_contact", related_id: contact }
    : isUuid(account)
      ? { related_type: "crm_account", related_id: account }
      : { related_type: null, related_id: null };
  const { error } = await ctx.supabase
    .from("tasks")
    .insert({
      owner_org_id: ctx.org,
      title,
      due_date: orNull(due),
      assignee_id: isUuid(assignee) ? assignee : null,
      created_by: ctx.userId,
      ...related,
    })
    .select("id")
    .single();
  if (error) return { error: crmError(error), values: typed(formData) };
  refresh(ctx.locale, isUuid(account) ? account : undefined);
  return { ok: true };
}

export async function setTaskStatus(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const account = str(formData, "accountId");
  if (!isUuid(id)) return;
  await ctx.supabase
    .from("tasks")
    .update({ status: str(formData, "status") === "done" ? "done" : "open" })
    .eq("id", id)
    .eq("owner_org_id", ctx.org);
  refresh(ctx.locale, isUuid(account) ? account : undefined);
}

export async function deleteTask(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const account = str(formData, "accountId");
  if (!isUuid(id)) return;
  await ctx.supabase.from("tasks").delete().eq("id", id).eq("owner_org_id", ctx.org);
  refresh(ctx.locale, isUuid(account) ? account : undefined);
}

// ── Notes ────────────────────────────────────────────────────────────────────

export async function saveNote(_prev: CrmState, formData: FormData): Promise<CrmState> {
  const ctx = await context(formData);
  const account = str(formData, "accountId");
  const id = str(formData, "id");
  const body = str(formData, "body");
  if (!isUuid(account)) return { error: "generic" };
  if (!body) return { fieldErrors: { body: "required" }, values: typed(formData) };
  if (body.length > 10_000) {
    return { fieldErrors: { body: "crm.tooLong" }, values: typed(formData) };
  }
  const { error } = isUuid(id)
    ? await ctx.supabase
        .from("notes")
        .update({ body })
        .eq("id", id)
        .eq("author_id", ctx.userId)
        .select("id")
        .single()
    : await ctx.supabase
        .from("notes")
        .insert({
          owner_org_id: ctx.org,
          body,
          author_id: ctx.userId,
          related_type: "crm_account",
          related_id: account,
        })
        .select("id")
        .single();
  if (error) return { error: crmError(error), values: typed(formData) };
  refresh(ctx.locale, account);
  return { ok: true };
}

export async function deleteNote(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const account = str(formData, "accountId");
  if (!isUuid(id)) return;
  await ctx.supabase.from("notes").delete().eq("id", id).eq("owner_org_id", ctx.org);
  refresh(ctx.locale, isUuid(account) ? account : undefined);
}
