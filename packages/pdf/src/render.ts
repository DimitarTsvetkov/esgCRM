// HTML to PDF with headless Chromium, then pdf-lib adds metadata and attaches the snapshot JSON,
// so anyone holding the PDF also holds the exact data it was printed from.
import { canonicalJson } from "@esg/factors";
import { PDFDocument } from "pdf-lib";
import { chromium } from "playwright-core";
import type { PassportSnapshot } from "./snapshot";
import type { VsmeSnapshot } from "./vsme-snapshot";

export interface PdfOptions {
  /**
   * Chromium or Chrome binary. Default: CHROMIUM_PATH; on Vercel or AWS Lambda (or PDF_CHROMIUM=serverless)
   * the packed @sparticuz/chromium; else Playwright's own download.
   */
  executablePath?: string | undefined;
  title: string;
  locale: string;
  snapshot: PassportSnapshot | VsmeSnapshot;
  hash: string;
  /** Running footer (Chromium template) for reports whose length varies. */
  footerHtml?: string;
}

export interface PrintMeta {
  executablePath?: string | undefined;
  title: string;
  locale: string;
  subject: string;
  keywords: string[];
  createdAt: Date;
  attachment?: { name: string; data: string; description: string };
  /** Chromium footer template; page margins then come from the template's @page rule. */
  footerHtml?: string | undefined;
}

/** Serverless hosts (Vercel, AWS Lambda) have no Chromium: use the packed one from @sparticuz/chromium. */
export function useServerlessChromium(env: Record<string, string | undefined> = process.env) {
  if (env.PDF_CHROMIUM === "serverless") return true;
  if (env.PDF_CHROMIUM === "local") return false;
  return Boolean(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME);
}

async function launchOptions(explicit: string | undefined) {
  const executablePath = explicit ?? process.env.CHROMIUM_PATH;
  if (executablePath) return { executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage"] };
  if (useServerlessChromium()) {
    // Unpacked to /tmp on first use (about 65 MB); later calls in the same instance reuse it.
    const { default: serverless } = await import("@sparticuz/chromium");
    return { executablePath: await serverless.executablePath(), args: serverless.args };
  }
  return { args: ["--no-sandbox", "--disable-dev-shm-usage"] };
}

/** Prints self-contained HTML to an A4 PDF, offline, and sets its metadata. */
export async function printPdf(html: string, meta: PrintMeta): Promise<Uint8Array> {
  const browser = await chromium.launch(await launchOptions(meta.executablePath));
  let printed: Buffer;
  try {
    const page = await browser.newPage();
    // Offline by design: everything the page needs is inline, so block any request it makes.
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    printed = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      ...(meta.footerHtml
        ? {
            displayHeaderFooter: true,
            headerTemplate: "<span></span>",
            footerTemplate: meta.footerHtml,
          }
        : {}),
    });
  } finally {
    await browser.close();
  }
  const pdf = await PDFDocument.load(printed);
  pdf.setTitle(meta.title);
  pdf.setLanguage(meta.locale);
  pdf.setSubject(meta.subject);
  pdf.setKeywords(meta.keywords);
  pdf.setProducer("ESG CRM");
  pdf.setCreator("ESG CRM");
  pdf.setCreationDate(meta.createdAt);
  pdf.setModificationDate(meta.createdAt);
  if (meta.attachment) {
    await pdf.attach(new TextEncoder().encode(meta.attachment.data), meta.attachment.name, {
      mimeType: "application/json",
      description: meta.attachment.description,
    });
  }
  return pdf.save();
}

export async function htmlToPdf(html: string, options: PdfOptions): Promise<Uint8Array> {
  return printPdf(html, {
    executablePath: options.executablePath,
    title: options.title,
    locale: options.locale,
    subject: `sha256:${options.hash}`,
    keywords: ["ESG", options.snapshot.issue.verifyCode],
    createdAt: new Date(options.snapshot.issue.issuedAt),
    attachment: {
      name: `${options.snapshot.kind === "vsme_basic" ? "vsme-report" : "esg-passport"}-snapshot.json`,
      data: canonicalJson(options.snapshot),
      description: `Snapshot the report was printed from (sha256 ${options.hash})`,
    },
    footerHtml: options.footerHtml,
  });
}
