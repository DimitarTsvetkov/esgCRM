import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  applyTemplate,
  csvSafe,
  guessDateFormat,
  normalizeCounterparty,
  normalizeCurrency,
  parseAmount,
  parseDate,
  parseIndicator,
  toCsv,
  toEur,
} from "../src/index";
import { analyzeFile, dedupeHashes, parseCamt053, sniffKind } from "../src/server";
import type { ParsedTransaction } from "../src/types";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(fileURLToPath(new URL(`../__fixtures__/${name}`, import.meta.url))));
const expected = (name: string) =>
  fileURLToPath(new URL(`../__fixtures__/${name}.expected.json`, import.meta.url));

describe("parseAmount", () => {
  it("reads Bulgarian and English number formats exactly", () => {
    expect(parseAmount("1 234,56", ",")?.toString()).toBe("1234.56");
    expect(parseAmount("1.234,56", ",")?.toString()).toBe("1234.56");
    expect(parseAmount("1\u00a0234,5", ",")?.toString()).toBe("1234.5");
    expect(parseAmount("1,234.56", ".")?.toString()).toBe("1234.56");
    expect(parseAmount("0.1", ".")!.plus(parseAmount("0.2", ".")!).toString()).toBe("0.3");
  });
  it("handles signs, brackets and currency marks", () => {
    expect(parseAmount("-12,50", ",")?.toString()).toBe("-12.5");
    expect(parseAmount("12,50-", ",")?.toString()).toBe("-12.5");
    expect(parseAmount("(12,50)", ",")?.toString()).toBe("-12.5");
    expect(parseAmount("+7", ",")?.toString()).toBe("7");
    expect(parseAmount("12,50 лв.", ",")?.toString()).toBe("12.5");
    expect(parseAmount("€ 9.99", ".")?.toString()).toBe("9.99");
  });
  it("rejects text that is not a number", () => {
    expect(parseAmount("12,5О", ",")).toBeNull(); // Cyrillic О instead of zero
    expect(parseAmount("abc", ",")).toBeNull();
    expect(parseAmount("", ",")).toBeNull();
    expect(parseAmount("1,2,3", ".")?.toString()).toBe("123");
    expect(parseAmount("1,2,3", ",")).toBeNull();
  });
});

describe("parseDate", () => {
  it("reads the common formats and checks the calendar", () => {
    expect(parseDate("31.12.2025", "dd.MM.yyyy")).toBe("2025-12-31");
    expect(parseDate("1.3.2026 14:05", "dd.MM.yyyy")).toBe("2026-03-01");
    expect(parseDate("03/04/2026", "MM/dd/yyyy")).toBe("2026-03-04");
    expect(parseDate("03/04/2026", "dd/MM/yyyy")).toBe("2026-04-03");
    expect(parseDate("29.02.2026", "dd.MM.yyyy")).toBeNull();
    expect(parseDate("29.02.2028", "dd.MM.yyyy")).toBe("2028-02-29");
    expect(parseDate("31.03.26", "dd.MM.yy")).toBe("2026-03-31");
    expect(parseDate("2026-04-31", "yyyy-MM-dd")).toBeNull();
  });
  it("guesses the format from samples", () => {
    expect(guessDateFormat(["01.03.2026", "15.03.2026"])).toBe("dd.MM.yyyy");
    expect(guessDateFormat(["2026-03-01"])).toBe("yyyy-MM-dd");
    expect(guessDateFormat(["03/25/2026", "04/01/2026"])).toBe("MM/dd/yyyy");
  });
});

describe("helpers", () => {
  it("normalises counterparties so the same company matches", () => {
    expect(normalizeCounterparty("„Транс Гориво“ ЕООД")).toBe("ТРАНС ГОРИВО");
    expect(normalizeCounterparty("Транс  гориво eood")).toBe("ТРАНС ГОРИВО");
    expect(normalizeCounterparty("Example Ltd.")).toBe("EXAMPLE");
    expect(normalizeCounterparty("  ")).toBeNull();
  });
  it("converts BGN with the fixed rate and leaves other currencies for later", () => {
    expect(toEur(new Decimal("195.583"), "BGN")).toBe("100");
    expect(toEur(new Decimal("10"), "EUR")).toBe("10");
    expect(toEur(new Decimal("10"), "USD")).toBeNull();
    expect(normalizeCurrency("лв.")).toBe("BGN");
    expect(normalizeCurrency("eur")).toBe("EUR");
    expect(normalizeCurrency("euro")).toBeNull();
  });
  it("reads debit and credit markers", () => {
    expect(parseIndicator("Д")).toBe("out");
    expect(parseIndicator("кт.")).toBe("in");
    expect(parseIndicator("Debit")).toBe("out");
    expect(parseIndicator("?")).toBeNull();
  });
  it("protects downloaded CSV from formula injection", () => {
    expect(csvSafe('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvSafe("-5")).toBe("'-5");
    expect(csvSafe("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvSafe("Кафе")).toBe("Кафе");
    expect(toCsv([["a", 1]]).startsWith("\uFEFFa,1")).toBe(true);
  });
});

describe("files", () => {
  it("recognises file types by their bytes", () => {
    expect(sniffKind(fixture("indicator.xlsx"))).toBe("xlsx");
    expect(sniffKind(fixture("camt053.xml"))).toBe("camt053");
    expect(sniffKind(fixture("en-signed.csv"))).toBe("csv");
    expect(sniffKind(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toBe("xls");
    expect(sniffKind(new TextEncoder().encode("%PDF-1.7\n"))).toBe("unknown");
    expect(sniffKind(new TextEncoder().encode("<html></html>"))).toBe("unknown");
  });

  it("refuses empty, too large and old Excel files with a reason", async () => {
    expect(await analyzeFile(new Uint8Array())).toEqual({ kind: "problem", problem: "empty" });
    expect(await analyzeFile(new Uint8Array(20 * 1024 * 1024 + 1))).toEqual({
      kind: "problem",
      problem: "too_large",
    });
    expect(await analyzeFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1]))).toEqual({
      kind: "problem",
      problem: "old_excel",
    });
  });

  it.each([
    ["bg-split-cp1251.csv", "windows-1251", "split"],
    ["en-signed.csv", "utf-8", "signed"],
    ["indicator.xlsx", null, "indicator"],
  ])("%s: detects the layout and reads every row", async (name, encoding, mode) => {
    const a = await analyzeFile(fixture(name));
    if (a.kind !== "table") throw new Error(`expected a table, got ${a.kind}`);
    expect(a.encoding).toBe(encoding);
    expect(a.guess.columnMap.amountMode).toBe(mode);
    const result = applyTemplate(a.rows, a.guess, { accountRef: a.account });
    await expect(
      JSON.stringify(
        { signature: a.signature, guess: a.guess, account: a.account, ...result },
        null,
        2,
      ),
    ).toMatchFileSnapshot(expected(name));
  });

  it("camt053.xml: splits batch entries, flips reversals, reports bad entries", async () => {
    const a = await analyzeFile(fixture("camt053.xml"));
    if (a.kind !== "camt053") throw new Error(`expected camt053, got ${a.kind}`);
    expect(a.result.accounts).toEqual(["BG80BNBG96611020345678"]);
    expect(a.result.transactions.map((t) => [t.amount, t.direction])).toEqual([
      ["250.4", "out"],
      ["5000", "in"],
      ["1000", "out"],
      ["800", "out"],
      ["250.4", "in"],
    ]);
    expect(a.result.errors.map((e) => e.reason)).toEqual(["direction_unknown"]);
    await expect(JSON.stringify(a.result, null, 2)).toMatchFileSnapshot(expected("camt053.xml"));
  });

  it("never expands XML entities", () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x "BOOM">]>
      <Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
      <Ntry><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-01-02</Dt></BookgDt>
      <AddtlNtryInf>&x;</AddtlNtryInf></Ntry></Stmt></BkToCstmrStmt></Document>`;
    const r = parseCamt053(xml);
    expect(r.transactions[0]?.description).not.toContain("BOOM");
  });
});

describe("dedupeHashes", () => {
  const base: ParsedTransaction = {
    row: 1,
    bookedAt: "2026-03-05",
    amount: "3.6",
    direction: "out",
    currency: "EUR",
    amountEur: "3.6",
    description: "Кафе",
    counterpartyName: null,
    counterpartyIban: null,
    reference: null,
    accountRef: null,
  };
  const org = "00000000-0000-4000-a000-000000000001";

  it("keeps two identical payments in one file apart", () => {
    const [a, b] = dedupeHashes(org, [base, { ...base, row: 2 }]);
    expect(a).not.toBe(b);
  });
  it("gives the same hashes when the same rows are imported again", () => {
    const rows = [base, { ...base, row: 2 }, { ...base, amount: "3.60", description: " КАФЕ " }];
    const first = dedupeHashes(org, rows);
    expect(dedupeHashes(org, rows)).toEqual(first);
    // "3.60" and " КАФЕ " are the same payment as "3.6" "Кафе": third of the same.
    expect(new Set(first).size).toBe(3);
  });
  it("matches the same payment from a CSV (no account) and an XML statement (with account)", () => {
    expect(dedupeHashes(org, [base])).toEqual(
      dedupeHashes(org, [{ ...base, accountRef: "BG80BNBG96611020345678", reference: "X" }]),
    );
  });
  it("is different for another company", () => {
    expect(dedupeHashes(org, [base])).not.toEqual(
      dedupeHashes("00000000-0000-4000-a000-000000000002", [base]),
    );
  });
});
