import { existsSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderInvoiceHtml, type InvoiceDocument } from "./invoice";
import { invoicePdf } from "./render-entry";

export const EXAMPLE_INVOICE: InvoiceDocument = {
  number: "0000000001",
  kind: "invoice",
  issueDate: "2026-12-13",
  taxEventDate: "2026-12-13",
  currency: "EUR",
  seller: {
    name: "Примерна Платформа ООД",
    eik: "131468980",
    vatNo: "BG131468980",
    address: "ул. Примерна 1, 1000 София",
    country: "BG",
  },
  buyer: {
    name: "А Логистика ООД",
    eik: "175074752",
    vatNo: null,
    address: "ул. Раковски 1, 1000 София",
    country: "BG",
  },
  lines: [
    {
      code: "subscription.growth.year",
      periodFrom: "2026-12-13",
      periodTo: "2027-12-12",
      quantity: 1,
      unitCents: 79_000,
      amountCents: 79_000,
    },
  ],
  subtotalCents: 79_000,
  vatCents: 15_800,
  totalCents: 94_800,
  vatRate: "20.00",
  vatTreatment: "standard",
  paymentMethod: "card",
  paidAt: "2026-12-13T08:00:00Z",
};

const CHROME = process.env.CHROMIUM_PATH ?? "/usr/bin/google-chrome";

describe("invoice", () => {
  it("prints the required details in Bulgarian", () => {
    const html = renderInvoiceHtml(EXAMPLE_INVOICE, "bg");
    for (const text of [
      "Фактура",
      "Оригинал",
      "0000000001",
      "13.12.2026",
      "Дата на данъчното събитие",
      "BG131468980",
      "175074752",
      "Абонамент за ESG платформа, план Growth, годишен",
      "Данъчна основа",
      "ДДС 20%",
      "948,00",
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).not.toContain("Invoice");
  });

  it("adds English under the Bulgarian labels and states the VAT basis", () => {
    const html = renderInvoiceHtml(
      {
        ...EXAMPLE_INVOICE,
        vatTreatment: "reverse_charge",
        vatRate: null,
        vatCents: 0,
        totalCents: 79_000,
      },
      "en",
    );
    expect(html).toContain("Фактура");
    expect(html).toContain("Invoice");
    expect(html).toContain("Reverse charge");
    expect(html).toContain("чл. 21, ал. 2 от ЗДДС");
    expect(html).not.toContain("ДДС 20%");
  });

  it("shows the VIES check and the corrected invoice's date", () => {
    const html = renderInvoiceHtml(
      {
        ...EXAMPLE_INVOICE,
        kind: "credit_note",
        relatedNumber: "0000000001",
        relatedDate: "2026-12-01",
        buyer: {
          ...EXAMPLE_INVOICE.buyer,
          country: "DE",
          vatNo: "DE123456789",
          vies: { checkedAt: "2026-12-13T08:00:01Z", requestId: "WAPI1" },
        },
      },
      "bg",
    );
    expect(html).toContain("0000000001 от 01.12.2026");
    expect(html).toContain("Проверен във VIES на 13.12.2026, № WAPI1");
  });

  it("escapes text from the buyer's details", () => {
    const html = renderInvoiceHtml(
      { ...EXAMPLE_INVOICE, buyer: { ...EXAMPLE_INVOICE.buyer, name: "<script>x</script>" } },
      "bg",
    );
    expect(html).not.toContain("<script>x");
  });

  it.skipIf(!existsSync(CHROME))(
    "prints one A4 page with the invoice data attached",
    async () => {
      const bytes = await invoicePdf(EXAMPLE_INVOICE, "bg", { executablePath: CHROME });
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBe(1);
      expect(pdf.getTitle()).toBe("Фактура 0000000001");
    },
    30_000,
  );
});
