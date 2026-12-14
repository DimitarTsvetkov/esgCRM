import "server-only";
import {
  applyTemplate,
  normalizeCounterparty,
  type ParseResult,
  type TableTemplate,
} from "@esg/ingest";
import { analyzeFile, dedupeHashes, sha256Hex } from "@esg/ingest/server";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const BATCH = 500;
const MAX_ERRORS_KEPT = 1000;

export type ImportOutcome = { importId: string } | { error: string };

/**
 * Reads the whole file again on the server, applies the confirmed template, and stores the
 * import and its transactions. Row-level security decides whether the user may do this.
 * Duplicates (same payment imported before) are skipped by the unique dedupe hash.
 */
export async function runImport(options: {
  supabase: Supabase;
  organizationId: string;
  userId: string;
  fileName: string;
  bytes: Uint8Array;
  template: TableTemplate | null;
  saveTemplate: boolean;
}): Promise<ImportOutcome> {
  const { supabase, organizationId, userId, bytes } = options;
  const analysis = await analyzeFile(bytes);
  if (analysis.kind === "problem") return { error: `problems.${analysis.problem}` };

  let result: ParseResult;
  let templateId: string | null = null;
  if (analysis.kind === "camt053") {
    result = analysis.result;
  } else {
    const template = options.template ?? analysis.guess;
    result = applyTemplate(analysis.rows, template, { accountRef: analysis.account });
    if (options.saveTemplate && result.transactions.length > 0) {
      templateId = await saveTemplate(supabase, organizationId, userId, analysis.signature, {
        ...template,
        encoding: analysis.encoding,
      });
    }
  }
  if (result.transactions.length === 0 && result.errors.length === 0) {
    return { error: "problems.noRows" };
  }

  const dates = result.transactions.map((t) => t.bookedAt).sort();
  const { data: created, error } = await supabase
    .from("imports")
    .insert({
      organization_id: organizationId,
      template_id: templateId,
      file_name: options.fileName.slice(0, 255),
      file_hash: sha256Hex(bytes),
      file_size: bytes.byteLength,
      format: analysis.format,
      encoding: analysis.encoding,
      status: result.transactions.length > 0 ? "completed" : "failed",
      rows_total: Math.max(result.total, result.transactions.length + result.errors.length),
      rows_error: result.errors.length,
      period_from: dates[0] ?? null,
      period_to: dates.at(-1) ?? null,
      error_report: result.errors.slice(0, MAX_ERRORS_KEPT),
      created_by: userId,
    })
    .select("id")
    .single();
  if (error?.message?.includes("plan_required")) return { error: "planRequired" };
  if (error || !created) return { error: "generic" };
  const importId = created.id as string;

  const hashes = dedupeHashes(organizationId, result.transactions);
  let inserted = 0;
  for (let i = 0; i < result.transactions.length; i += BATCH) {
    const rows = result.transactions.slice(i, i + BATCH).map((t, j) => ({
      organization_id: organizationId,
      import_id: importId,
      account_ref: t.accountRef,
      booked_at: t.bookedAt,
      amount: t.amount,
      currency: t.currency,
      amount_eur: t.amountEur,
      direction: t.direction,
      description: t.description,
      counterparty_name: t.counterpartyName,
      counterparty_norm: normalizeCounterparty(t.counterpartyName),
      counterparty_iban: t.counterpartyIban,
      reference: t.reference,
      dedupe_hash: hashes[i + j]!,
    }));
    const { data, error: insertError } = await supabase
      .from("transactions")
      .upsert(rows, { onConflict: "organization_id,dedupe_hash", ignoreDuplicates: true })
      .select("id");
    if (insertError) {
      // Keep what was stored so far visible; the summary shows the counts we reached.
      await finish(supabase, importId, inserted, result.transactions.length - inserted, true);
      return { error: "generic" };
    }
    inserted += data?.length ?? 0;
  }
  const finished = await finish(
    supabase,
    importId,
    inserted,
    result.transactions.length - inserted,
    false,
  );
  return finished ? { importId } : { error: "generic" };
}

async function finish(
  supabase: Supabase,
  importId: string,
  imported: number,
  duplicates: number,
  failed: boolean,
): Promise<boolean> {
  const { error } = await supabase
    .from("imports")
    .update({
      rows_imported: imported,
      rows_duplicate: failed ? 0 : duplicates,
      ...(failed ? { status: "failed" } : {}),
    })
    .eq("id", importId);
  return !error;
}

// Saves (or updates) the company's own template for this header layout.
async function saveTemplate(
  supabase: Supabase,
  organizationId: string,
  userId: string,
  signature: string,
  template: TableTemplate & { encoding: string | null },
): Promise<string | null> {
  const values = {
    column_map: { ...template.columnMap, headerRow: template.headerRow },
    date_format: template.dateFormat,
    decimal_sep: template.decimalSep,
    encoding: template.encoding,
    detection: { defaultCurrency: template.defaultCurrency },
  };
  const { data: existing } = await supabase
    .from("import_templates")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("header_signature", signature)
    .maybeSingle();
  if (existing) {
    await supabase.from("import_templates").update(values).eq("id", existing.id);
    return existing.id as string;
  }
  const { data } = await supabase
    .from("import_templates")
    .insert({
      ...values,
      organization_id: organizationId,
      name: signature.slice(0, 120),
      header_signature: signature,
      created_by: userId,
    })
    .select("id")
    .single();
  return (data?.id as string | undefined) ?? null;
}

/** The company's saved template for this header layout, if any. */
export async function findTemplate(
  supabase: Supabase,
  organizationId: string,
  signature: string,
): Promise<TableTemplate | null> {
  const { data } = await supabase
    .from("import_templates")
    .select("column_map, date_format, decimal_sep, detection, organization_id")
    .eq("header_signature", signature)
    .or(`organization_id.eq.${organizationId},organization_id.is.null`)
    .order("organization_id", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const { headerRow, ...columnMap } = data.column_map as TableTemplate["columnMap"] & {
    headerRow: number;
  };
  return {
    headerRow,
    columnMap,
    dateFormat: data.date_format,
    decimalSep: data.decimal_sep,
    defaultCurrency:
      (data.detection as { defaultCurrency?: string } | null)?.defaultCurrency ?? "EUR",
  } as TableTemplate;
}
