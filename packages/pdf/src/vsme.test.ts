import { existsSync } from "node:fs";
import { VS_2026 } from "@esg/catalogue";
import { PDFDocument } from "pdf-lib";
import readXlsxFile, { readSheet } from "read-excel-file/node";
import { describe, expect, it } from "vitest";
import { EXAMPLE_VSME_SNAPSHOT } from "./example";
import { htmlToPdf } from "./render";
import { snapshotHash } from "./snapshot";
import { renderVsmeHtml, vsmeFooterHtml } from "./vsme";
import { datapointRows, vsmeXlsx } from "./vsme-xlsx";

const chrome = process.env.CHROMIUM_PATH ?? "/usr/bin/google-chrome";
const s = EXAMPLE_VSME_SNAPSHOT;
const hash = snapshotHash(s);
const html = (locale: "bg" | "en") =>
  renderVsmeHtml(s, {
    locale,
    verifyUrl: `https://app.example/${locale}/v/${s.issue.verifyCode}`,
    verifyHost: "app.example/v",
    qrSvg: "<svg></svg>",
    hash,
  });

describe("the example snapshot", () => {
  it("lists every datapoint of the catalogue, in order", () => {
    const codes = VS_2026.sections.flatMap((x) => x.datapoints.map((d) => d.code));
    expect(s.datapoints.map((d) => d.code)).toEqual(codes);
  });
});

describe("renderVsmeHtml", () => {
  it("prints every section and datapoint in one language", () => {
    const bg = html("bg");
    for (const section of VS_2026.sections) expect(bg).toContain(section.title_bg);
    expect(bg).toContain("Делегиран регламент (ЕС) 2026/1560");
    expect(bg).toContain("Безсрочен");
    expect(bg).not.toContain("Permanent");
    const en = html("en");
    expect(en).toContain("Employees by type of contract");
    expect(en).not.toContain("Служители по вид договор");
  });

  it("shows not applicable and omitted answers with their reason", () => {
    const bg = html("bg");
    expect(bg).toContain("Не се отнася");
    expect(bg).toContain("Причина: Няма дъщерни дружества");
    expect(bg).toContain("Пропуснато по изключение (приложение I, т. 22)");
  });

  it("formats numbers, money, percentages and options for the language", () => {
    const bg = html("bg");
    expect(bg).toMatch(/850\s000,00/u);
    expect(bg).toContain("18,17 t CO₂e");
    expect(bg).toContain("64 %");
    expect(bg).toContain("ЕООД");
    const en = html("en");
    expect(en).toContain("€850,000.00");
    expect(en).toContain("64%");
  });

  it("adds the calculation annex and the disclaimer", () => {
    const en = html("en");
    expect(en).toContain("Annex: emissions calculation");
    expect(en).toContain("It is not an audit or assurance engagement");
    expect(en).toContain(hash);
    const noRun = renderVsmeHtml(
      { ...s, footprint: null, totals: null },
      { locale: "en", verifyUrl: "x", verifyHost: "x", qrSvg: "", hash },
    );
    expect(noRun).not.toContain("Annex: emissions calculation");
  });

  it("never calls itself certified or verified", () => {
    for (const locale of ["bg", "en"] as const) {
      const text = html(locale).toLowerCase();
      for (const word of ["certified", "сертифициран", "verified", "верифи", "esg certificate"]) {
        expect(text).not.toContain(word);
      }
    }
  });

  it("escapes the company name in the running footer", () => {
    const footer = vsmeFooterHtml(
      { ...s, company: { ...s.company, legalName: "A <b> & Co" } },
      "bg",
    );
    expect(footer).toContain("A &lt;b&gt; &amp; Co");
    expect(footer).toContain('<span class="pageNumber"></span>');
    expect(footer).toContain('<span class="totalPages"></span>');
  });
});

describe("vsme xlsx", () => {
  it("puts one value per row, numbers as numbers, with codes and keys", () => {
    const rows = datapointRows(s, "en");
    expect(rows[0]!.length).toBe(13);
    const find = (code: string, row?: string, column?: string) =>
      rows.find(
        (r) =>
          r[1] === code &&
          (row === undefined || r[4] === row) &&
          (column === undefined || r[6] === column),
      );
    expect(find("B1.turnover_eur")![8]).toEqual({ value: 850000, type: Number });
    expect(find("B1.turnover_eur")![9]).toBe("€850,000.00");
    expect(find("B8.by_gender", "female", "count")![8]).toEqual({ value: 4, type: Number });
    expect(find("B2.topics", "climate", "policy")![8]).toBe("yes");
    expect(find("B1.subsidiaries")![11]).toBe("Not applicable");
    expect(find("B1.subsidiaries")![12]).toBe("Няма дъщерни дружества");
  });

  it("writes a workbook Excel can open", async () => {
    const bytes = await vsmeXlsx(s, {
      locale: "bg",
      verifyUrl: "https://app.example/bg/v/x",
      hash,
    });
    const sheets = await readXlsxFile(bytes);
    expect(sheets.map((x) => x.sheet)).toEqual(["Отчет", "Показатели", "Емисии"]);
    const data = await readSheet(bytes, "Показатели");
    expect(data[0]![1]).toBe("Код");
    expect(data.some((r) => r[1] === "B3.scope1_t" && r[8] === 18.17)).toBe(true);
  });
});

describe.skipIf(!existsSync(chrome))("VSME PDF", () => {
  it("prints several A4 pages with a footer and the snapshot attached", async () => {
    const bytes = await htmlToPdf(html("bg"), {
      executablePath: chrome,
      title: "Отчет",
      locale: "bg",
      snapshot: s,
      hash,
      footerHtml: vsmeFooterHtml(s, "bg"),
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(2);
    expect(pdf.getSubject()).toBe(`sha256:${hash}`);
  }, 60_000);
});
