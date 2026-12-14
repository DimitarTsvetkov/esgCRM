// Rendering: HTML templates, QR code and Chromium PDF. Import only from route handlers or jobs.
import { canonicalJson } from "@esg/factors";
import type { Locale } from "@esg/i18n";
import { renderInvoiceHtml, type InvoiceDocument } from "./invoice";
import { printPdf } from "./render";

export { renderPassportHtml, type PassportOptions, type ReportStatus } from "./passport";
export { renderInvoiceHtml, type InvoiceDocument, type InvoiceParty } from "./invoice";
export { renderVsmeHtml, vsmeFooterHtml, type VsmeOptions } from "./vsme";
export { vsmeXlsx, type VsmeXlsxOptions } from "./vsme-xlsx";
export { htmlToPdf, printPdf, type PdfOptions, type PrintMeta } from "./render";
export { qrSvg } from "./qr";

/** Prints an invoice; the invoice data is attached to the PDF as JSON. */
export async function invoicePdf(
  doc: InvoiceDocument,
  locale: Locale,
  options: { executablePath?: string | undefined } = {},
): Promise<Uint8Array> {
  return printPdf(renderInvoiceHtml(doc, locale), {
    executablePath: options.executablePath,
    title: `${doc.kind === "credit_note" ? "Кредитно известие" : "Фактура"} ${doc.number}`,
    locale: "bg",
    subject: `${doc.seller.name} → ${doc.buyer.name}`,
    keywords: ["invoice", doc.number],
    createdAt: new Date(`${doc.issueDate}T12:00:00Z`),
    attachment: {
      name: `invoice-${doc.number}.json`,
      data: canonicalJson(doc),
      description: `Invoice ${doc.number}`,
    },
  });
}
