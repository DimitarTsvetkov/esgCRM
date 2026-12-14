"use server";

import { can } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import type { TableTemplate } from "@esg/ingest";
import { analyzeFile, MAX_FILE_BYTES } from "@esg/ingest/server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "@/i18n/navigation";
import { parseTemplate } from "@/lib/import-template";
import { categorizePending } from "@/lib/categorize";
import { findTemplate, runImport } from "@/lib/imports";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** What the browser needs to show the column mapper or the XML summary. */
export type AnalyzeState =
  | { status: "idle" }
  | { status: "error"; error: string }
  | {
      status: "table";
      fileName: string;
      format: "csv" | "xlsx";
      /** The first rows of the file (enough to pick the header and preview). */
      rows: string[][];
      template: TableTemplate;
      fromSaved: boolean;
      account: string | null;
    }
  | {
      status: "camt053";
      fileName: string;
      account: string | null;
      count: number;
      errors: number;
      preview: {
        bookedAt: string;
        amount: string;
        currency: string;
        direction: "in" | "out";
        counterpartyName: string | null;
        description: string | null;
      }[];
    };

const PREVIEW_ROWS = 40;

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  return { locale, user: user!, active: active!, supabase: await createClient() };
}

async function readUpload(
  formData: FormData,
): Promise<{ name: string; bytes: Uint8Array } | string> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return "problems.empty";
  if (file.size > MAX_FILE_BYTES) return "problems.too_large";
  return { name: file.name || "statement", bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Step 1: read the file and propose a mapping. Nothing is stored yet. */
export async function analyzeUpload(_: AnalyzeState, formData: FormData): Promise<AnalyzeState> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "bank_files")) return { status: "error", error: "team.notAllowed" };
  const upload = await readUpload(formData);
  if (typeof upload === "string") return { status: "error", error: upload };
  const analysis = await analyzeFile(upload.bytes);
  if (analysis.kind === "problem") {
    return { status: "error", error: `problems.${analysis.problem}` };
  }
  if (analysis.kind === "camt053") {
    const { transactions, errors, accounts } = analysis.result;
    if (transactions.length === 0 && errors.length === 0) {
      return { status: "error", error: "problems.noRows" };
    }
    return {
      status: "camt053",
      fileName: upload.name,
      account: accounts[0] ?? null,
      count: transactions.length,
      errors: errors.length,
      preview: transactions.slice(0, 10).map((t) => ({
        bookedAt: t.bookedAt,
        amount: t.amount,
        currency: t.currency,
        direction: t.direction,
        counterpartyName: t.counterpartyName,
        description: t.description,
      })),
    };
  }
  const saved = await findTemplate(ctx.supabase, ctx.active.organizationId, analysis.signature);
  const template = saved ?? analysis.guess;
  return {
    status: "table",
    fileName: upload.name,
    format: analysis.format,
    rows: analysis.rows.slice(0, Math.max(PREVIEW_ROWS, template.headerRow + 13)),
    template,
    fromSaved: saved !== null,
    account: analysis.account,
  };
}

/** Step 2: import with the confirmed mapping, then open the summary. */
export async function confirmImport(formData: FormData): Promise<{ error: string }> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "bank_files")) return { error: "team.notAllowed" };
  const upload = await readUpload(formData);
  if (typeof upload === "string") return { error: upload };
  const rawTemplate = formData.get("template");
  const template = rawTemplate ? parseTemplate(rawTemplate) : null;
  if (rawTemplate && !template) return { error: "generic" };
  const outcome = await runImport({
    supabase: ctx.supabase,
    organizationId: ctx.active.organizationId,
    userId: ctx.user.id,
    fileName: upload.name,
    bytes: upload.bytes,
    template,
    saveTemplate: formData.get("saveTemplate") === "on",
  });
  if ("error" in outcome) return outcome;
  // Rules decide at once (no cost, nothing leaves the server); Claude takes the rest after the
  // response is sent, so the summary appears straight away.
  const { stillPending } = await categorizePending(
    ctx.supabase,
    ctx.active.organizationId,
    ctx.locale,
    { rulesOnly: true },
  );
  if (stillPending > 0) {
    after(async () => {
      await categorizePending(ctx.supabase, ctx.active.organizationId, ctx.locale);
    });
  }
  revalidatePath(`/${ctx.locale}/imports`);
  revalidatePath(`/${ctx.locale}/transactions`);
  redirect({ href: `/imports/${outcome.importId}`, locale: ctx.locale });
  return { error: "" };
}

/** Owners and admins remove an import; its transactions go with it (ON DELETE CASCADE). */
export async function deleteImport(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = formData.get("id");
  if (typeof id !== "string" || !can(ctx.active.role, "data.delete")) return;
  await ctx.supabase
    .from("imports")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.active.organizationId);
  revalidatePath(`/${ctx.locale}/imports`);
  revalidatePath(`/${ctx.locale}/transactions`);
  redirect({ href: "/imports?deleted=1", locale: ctx.locale });
}
