import { existsSync } from "node:fs";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { EXAMPLE_SNAPSHOT, EXAMPLE_SNAPSHOT_V1 } from "./example";
import { renderPassportHtml } from "./passport";
import { qrSvg } from "./qr";
import { htmlToPdf } from "./render";
import { snapshotHash } from "./snapshot";

const chrome = process.env.CHROMIUM_PATH ?? "/usr/bin/google-chrome";
const hash = snapshotHash(EXAMPLE_SNAPSHOT);

async function html(locale: "bg" | "en") {
  return renderPassportHtml(EXAMPLE_SNAPSHOT, {
    locale,
    verifyUrl: `https://app.example/${locale}/v/7K3M-Q9TX-4HDE`,
    verifyHost: "app.example/v",
    qrSvg: await qrSvg(`https://app.example/${locale}/v/7K3M-Q9TX-4HDE`),
    hash,
  });
}

describe("renderPassportHtml", () => {
  it("prints in one language only", async () => {
    const bg = await html("bg");
    expect(bg).toContain('<html lang="bg">');
    expect(bg).toContain("ESG паспорт");
    expect(bg).toContain("Обхват 1");
    expect(bg).not.toContain("Scope 1");
    const en = await html("en");
    expect(en).toContain("Scope 1");
    expect(en).not.toContain("Обхват");
  });

  it("never calls itself certified or verified", async () => {
    for (const locale of ["bg", "en"] as const) {
      const text = (await html(locale)).toLowerCase();
      // The company's own certifications (ISO 14001 etc., VSME B1) are listed by name; the
      // passport itself is never described as certified, verified or a certificate.
      for (const word of [
        "certified",
        "сертифициран",
        "esg certificate",
        "esg сертификат",
        "verified",
        "верифи",
        "green passport",
        "зелен паспорт",
      ]) {
        expect(text).not.toContain(word);
      }
    }
  });

  it("prints the E/S/G page for schema 2 and keeps schema 1 passports as issued", async () => {
    const v2 = await html("bg");
    expect(v2).toContain("Околна среда, социални въпроси и управление");
    expect(v2).toContain("Страница 3 от 3");
    expect(v2).toContain("ISO 14001:2015");
    expect(v2).toContain("Изменение на климата");
    expect(v2).toContain("План за намаляване");
    expect(v2).toContain("Подмяна на осветлението с LED");
    expect(v2).toContain("Нови гуми с нисък разход");
    expect(v2).toContain("Действия в ход: 2.");
    const v1 = renderPassportHtml(EXAMPLE_SNAPSHOT_V1, {
      locale: "bg",
      verifyUrl: "https://app.example/bg/v/7K3M-Q9TX-4HDE",
      verifyHost: "app.example/v",
      qrSvg: "<svg></svg>",
      hash,
    });
    expect(v1).not.toContain("Околна среда, социални въпроси и управление");
    expect(v1).toContain("Страница 2 от 2");
    const noPlan = renderPassportHtml(withoutPlan, {
      locale: "en",
      verifyUrl: "https://app.example/en/v/x",
      verifyHost: "x",
      qrSvg: "",
      hash,
    });
    expect(noPlan).not.toContain("Reduction plan");
  });

  it("does not print a band while the score is preliminary", () => {
    const preliminary = renderPassportHtml(
      { ...EXAMPLE_SNAPSHOT, score: { ...EXAMPLE_SNAPSHOT.score!, preliminary: true } },
      {
        locale: "en",
        verifyUrl: "https://app.example/en/v/7K3M-Q9TX-4HDE",
        verifyHost: "app.example/v",
        qrSvg: "<svg></svg>",
        hash,
      },
    );
    expect(preliminary).toContain("The score is shown once the questionnaire is at least 50%");
    expect(preliminary).not.toContain('class="band-letter"');
  });
});

function dropPlan(s: typeof EXAMPLE_SNAPSHOT) {
  const copy = { ...s };
  delete copy.plan;
  return copy;
}
const withoutPlan = dropPlan(EXAMPLE_SNAPSHOT);

describe.skipIf(!existsSync(chrome))("htmlToPdf", () => {
  it("makes a three-page A4 PDF with the snapshot attached", async () => {
    const bytes = await htmlToPdf(await html("bg"), {
      executablePath: chrome,
      title: "ESG паспорт",
      locale: "bg",
      snapshot: EXAMPLE_SNAPSHOT,
      hash,
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(3);
    const { width, height } = pdf.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
    expect(pdf.getSubject()).toBe(`sha256:${hash}`);
    const names = pdf.catalog.lookup(PDFName.of("Names"), PDFDict);
    expect(names.has(PDFName.of("EmbeddedFiles"))).toBe(true);
  }, 60_000);
});
