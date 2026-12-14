import "server-only";
import type { Locale } from "@esg/i18n";
import { snapshotHash, type PassportSnapshot } from "@esg/pdf";
import { htmlToPdf, qrSvg, renderPassportHtml } from "@esg/pdf/render";
import { siteUrl } from "./env";
import { displayStatus, verifyUrl, type ReportRow } from "./passport";

/** Prints a stored report row (with its snapshot) in the chosen language. */
export async function renderStoredPassport(
  row: ReportRow & { snapshot: PassportSnapshot },
  locale: Locale,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const snapshot = row.snapshot;
  // The stored hash must still match: a mismatch means the snapshot was altered.
  const hash = snapshotHash(snapshot);
  if (hash !== row.snapshot_hash) throw new Error(`Snapshot hash mismatch for report ${row.id}`);
  const url = verifyUrl(locale, row.verify_code);
  const html = renderPassportHtml(snapshot, {
    locale,
    verifyUrl: url,
    verifyHost: `${new URL(siteUrl()).host}/${locale}/v`,
    qrSvg: await qrSvg(url),
    hash,
    status: displayStatus(row),
  });
  const bytes = await htmlToPdf(html, {
    title: `${snapshot.company.legalName} · ESG ${snapshot.period.from.slice(0, 4)}`,
    locale,
    snapshot,
    hash,
  });
  const year = snapshot.period.from.slice(0, 4);
  return { bytes, fileName: `esg-passport-${year}-v${row.version}-${locale}.pdf` };
}
