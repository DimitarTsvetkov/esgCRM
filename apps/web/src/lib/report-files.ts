import "server-only";
import type { Locale } from "@esg/i18n";
import { snapshotHash, type PassportSnapshot, type VsmeSnapshot } from "@esg/pdf";
import { htmlToPdf, qrSvg, renderVsmeHtml, vsmeFooterHtml, vsmeXlsx } from "@esg/pdf/render";
import { siteUrl } from "./env";
import { displayStatus, REPORT_COLUMNS, verifyUrl, type ReportRow } from "./passport";
import { renderStoredPassport } from "./passport-pdf";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Stored = ReportRow & { kind: "esg_passport" | "vsme_basic"; snapshot: unknown };
export interface ReportFile {
  bytes: Uint8Array;
  fileName: string;
}

async function loadStored(supabase: Supabase, id: string): Promise<Stored | null> {
  const { data } = await supabase
    .from("reports")
    .select(`${REPORT_COLUMNS}, kind, snapshot`)
    .eq("id", id)
    .in("kind", ["esg_passport", "vsme_basic"])
    .maybeSingle();
  if (!data) return null;
  const row = data as Stored;
  // The stored hash must still match: a mismatch means the snapshot was altered.
  if (snapshotHash(row.snapshot as object) !== row.snapshot_hash) {
    throw new Error(`Snapshot hash mismatch for report ${row.id}`);
  }
  return row;
}

async function vsmePdf(row: Stored, locale: Locale): Promise<ReportFile> {
  const snapshot = row.snapshot as VsmeSnapshot;
  const url = verifyUrl(locale, row.verify_code);
  const html = renderVsmeHtml(snapshot, {
    locale,
    verifyUrl: url,
    verifyHost: `${new URL(siteUrl()).host}/${locale}/v`,
    qrSvg: await qrSvg(url),
    hash: row.snapshot_hash,
    status: displayStatus(row),
  });
  const bytes = await htmlToPdf(html, {
    title: `${snapshot.company.legalName} · VSME ${snapshot.period.from.slice(0, 4)}`,
    locale,
    snapshot,
    hash: row.snapshot_hash,
    footerHtml: vsmeFooterHtml(snapshot, locale),
  });
  const year = snapshot.period.from.slice(0, 4);
  return { bytes, fileName: `vsme-report-${year}-v${row.version}-${locale}.pdf` };
}

/** Prints a stored report (passport or VSME report) in the chosen language, from its snapshot. */
export async function reportPdf(
  supabase: Supabase,
  id: string,
  locale: Locale,
): Promise<ReportFile | null> {
  const row = await loadStored(supabase, id);
  if (!row) return null;
  if (row.kind === "vsme_basic") return vsmePdf(row, locale);
  return renderStoredPassport(row as ReportRow & { snapshot: PassportSnapshot }, locale);
}

/** The VSME report's datapoints as an Excel workbook, from the snapshot. */
export async function reportXlsx(
  supabase: Supabase,
  id: string,
  locale: Locale,
): Promise<ReportFile | null> {
  const row = await loadStored(supabase, id);
  if (!row || row.kind !== "vsme_basic") return null;
  const snapshot = row.snapshot as VsmeSnapshot;
  const bytes = await vsmeXlsx(snapshot, {
    locale,
    verifyUrl: verifyUrl(locale, row.verify_code),
    hash: row.snapshot_hash,
  });
  const year = snapshot.period.from.slice(0, 4);
  return { bytes, fileName: `vsme-report-${year}-v${row.version}-${locale}.xlsx` };
}
