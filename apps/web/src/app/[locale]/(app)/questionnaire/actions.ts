"use server";

import {
  getDatapoint,
  getSection,
  parseAnswer,
  statusFor,
  type AnswerStatus,
} from "@esg/catalogue";
import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorKey } from "@/lib/errors";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Permission checks happen in the database (RLS on questionnaire_answers, evidence_files and
// storage.objects). These actions validate input against the catalogue and translate errors.

export type SaveResult =
  { ok: true; status: AnswerStatus; value: unknown } | { ok: false; error: string };

const yearSchema = z.number().int().min(2015).max(2100);

async function context() {
  const user = await getUser();
  if (!user) return null;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (!active || !canEdit(active, "questionnaire")) return null;
  return { user, active, supabase: await createClient() };
}

function revalidate(code: string) {
  revalidatePath(`/[locale]/questionnaire`, "page");
  revalidatePath(`/[locale]/questionnaire/${code.split(".")[0]}`, "page");
}

/** Saves one answer as the person types (save-as-you-go). */
export async function saveAnswer(input: {
  year: number;
  code: string;
  value: unknown;
}): Promise<SaveResult> {
  const dp = getDatapoint(input.code);
  if (!dp || !yearSchema.safeParse(input.year).success) return { ok: false, error: "generic" };
  const parsed = parseAnswer(dp, input.value);
  if (!parsed.ok) return { ok: false, error: `questionnaire.invalid.${parsed.error}` };
  const ctx = await context();
  if (!ctx) return { ok: false, error: "team.notAllowed" };
  const status = statusFor(dp, parsed.value);
  const { error } = await ctx.supabase.from("questionnaire_answers").upsert(
    {
      organization_id: ctx.active.organizationId,
      catalogue_id: "vs-2026",
      reporting_year: input.year,
      datapoint_code: dp.code,
      value: parsed.value,
      status,
      reason: null,
      updated_by: ctx.user.id,
    },
    { onConflict: "organization_id,catalogue_id,reporting_year,datapoint_code" },
  );
  if (error) return { ok: false, error: dbErrorKey(error) };
  revalidate(dp.code);
  return { ok: true, status, value: parsed.value };
}

/**
 * Marks a datapoint as not applicable (only "if applicable" datapoints, Annex I para 15) or as
 * omitted under the para 22 exemption. Both need a reason.
 */
export async function markAnswer(input: {
  year: number;
  code: string;
  status: "not_applicable" | "omitted";
  reason: string;
}): Promise<SaveResult> {
  const dp = getDatapoint(input.code);
  if (!dp || !yearSchema.safeParse(input.year).success) return { ok: false, error: "generic" };
  if (input.status === "not_applicable" && !dp.conditional) return { ok: false, error: "generic" };
  if (input.status !== "not_applicable" && input.status !== "omitted") {
    return { ok: false, error: "generic" };
  }
  const reason = String(input.reason ?? "").trim();
  if (!reason) return { ok: false, error: "questionnaire.invalid.reason" };
  if (reason.length > 1000) return { ok: false, error: "questionnaire.invalid.too_long" };
  const ctx = await context();
  if (!ctx) return { ok: false, error: "team.notAllowed" };
  const { error } = await ctx.supabase.from("questionnaire_answers").upsert(
    {
      organization_id: ctx.active.organizationId,
      catalogue_id: "vs-2026",
      reporting_year: input.year,
      datapoint_code: dp.code,
      value: null,
      status: input.status,
      reason,
      updated_by: ctx.user.id,
    },
    { onConflict: "organization_id,catalogue_id,reporting_year,datapoint_code" },
  );
  if (error) return { ok: false, error: dbErrorKey(error) };
  revalidate(dp.code);
  return { ok: true, status: input.status, value: null };
}

// ── Evidence ────────────────────────────────────────────────────────────────────

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/csv",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/msword",
]);

export interface EvidenceState {
  error?: string;
  uploaded?: string;
}

export async function uploadEvidence(_: EvidenceState, formData: FormData): Promise<EvidenceState> {
  const section = getSection(String(formData.get("section") ?? ""));
  const year = Number(formData.get("year"));
  const file = formData.get("file");
  if (!section || !yearSchema.safeParse(year).success) return { error: "generic" };
  if (!(file instanceof File) || file.size === 0) return { error: "questionnaire.evidence.empty" };
  if (file.size > MAX_BYTES) return { error: "questionnaire.evidence.tooLarge" };
  if (!ALLOWED_TYPES.has(file.type)) return { error: "questionnaire.evidence.badType" };
  const ctx = await context();
  if (!ctx) return { error: "team.notAllowed" };

  const bytes = Buffer.from(await file.arrayBuffer());
  const path = `${ctx.active.organizationId}/${year}/${section.code}/${randomUUID()}`;
  const fileName =
    [...file.name]
      .filter((c) => c.charCodeAt(0) >= 32)
      .join("")
      .slice(0, 200) || "file";
  const stored = await ctx.supabase.storage
    .from("evidence")
    .upload(path, bytes, { contentType: file.type, upsert: false });
  if (stored.error) return { error: dbErrorKey({ message: stored.error.message }) };
  const { error } = await ctx.supabase.from("evidence_files").insert({
    organization_id: ctx.active.organizationId,
    reporting_year: year,
    section_code: section.code,
    storage_path: path,
    file_name: fileName,
    content_type: file.type,
    size_bytes: file.size,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    uploaded_by: ctx.user.id,
  });
  if (error) {
    // No row, so the stored object is an orphan and may be removed (storage policy).
    await ctx.supabase.storage.from("evidence").remove([path]);
    return { error: dbErrorKey(error) };
  }
  revalidatePath(`/[locale]/questionnaire/${section.code}`, "page");
  return { uploaded: fileName };
}

export async function deleteEvidence(formData: FormData): Promise<void> {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("evidence_files")
    .delete()
    .eq("id", id.data)
    .select("storage_path, section_code");
  const row = data?.[0];
  if (!row) return;
  await supabase.storage.from("evidence").remove([row.storage_path as string]);
  revalidatePath(`/[locale]/questionnaire/${row.section_code as string}`, "page");
}
