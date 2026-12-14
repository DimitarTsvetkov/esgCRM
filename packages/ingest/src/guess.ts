// Finds the header row of a bank export and guesses which column is which, from Bulgarian and
// English column names. The user always sees and confirms the guess in the column mapper.
import { guessDecimalSep } from "./amount";
import { guessDateFormat } from "./date";
import { parseIndicator } from "./mapping";
import type { ColumnMap, TableTemplate } from "./types";

type Field =
  | "date"
  | "debit"
  | "credit"
  | "amount"
  | "indicator"
  | "currency"
  | "description"
  | "counterparty"
  | "counterpartyIban"
  | "reference"
  | "account";

// Order matters: the first field whose words match a column wins.
const WORDS: [Field, RegExp][] = [
  [
    "counterpartyIban",
    /(iban|сметка).*(контрагент|получател|наредител|бенефициент|counterparty|beneficiary|payee)|(контрагент|counterparty).*(iban|сметка|account)/,
  ],
  ["indicator", /^(д\/к|дт\/кт|д\/c|d\/c|dr\/cr|debit\/credit|дебит\/кредит|тип|type|вид)$/],
  ["debit", /дебит|debit|теглен|разход|withdraw|^dt$|^дт$|^out$/],
  ["credit", /кредит|credit|постъпл|приход|deposit|^kt$|^кт$|^in$/],
  ["date", /дата|вальор|date|booking|booked|posted/],
  ["amount", /сума|amount|стойност|value|^sum$/],
  ["currency", /валута|currency|^ccy$|^вал$/],
  [
    "counterparty",
    /контрагент|наредител|получател|бенефициент|counterparty|beneficiary|payee|payer|name|име/,
  ],
  [
    "description",
    /основание|описание|детайли|информация|пояснение|description|details|narrative|purpose|remittance|text|info/,
  ],
  ["account", /^(iban|сметка|account|account number|номер на сметка)$/],
  ["reference", /референция|reference|документ|^ref|номер|^no$|id$/],
];

export function normalizeHeader(cell: string | undefined): string {
  return (cell ?? "").toLocaleLowerCase("bg").replace(/\s+/g, " ").trim();
}

/** The same header row always gives the same signature; used to reuse a saved mapping. */
export function headerSignature(header: readonly string[]): string {
  return header.map(normalizeHeader).join("|").replace(/\|+$/, "");
}

/** The first of the top 30 rows that names at least a date and an amount-like column. */
export function findHeaderRow(rows: readonly (readonly string[])[]): number {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const names = (rows[i] ?? []).map(normalizeHeader);
    const hasDate = names.some((n) => /дата|вальор|date/.test(n));
    const hasMoney = names.some((n) => /сума|amount|дебит|кредит|debit|credit|стойност/.test(n));
    if (hasDate && hasMoney) return i;
  }
  return 0;
}

/** A first guess at the template for this table. */
export function guessTemplate(rows: readonly (readonly string[])[]): TableTemplate {
  const headerRow = findHeaderRow(rows);
  const header = (rows[headerRow] ?? []).map(normalizeHeader);
  const found: Partial<Record<Field, number[]>> = {};
  header.forEach((name, index) => {
    if (!name) return;
    const match = WORDS.find(([, re]) => re.test(name));
    if (!match) return;
    (found[match[0]] ??= []).push(index);
  });
  const first = (f: Field) => found[f]?.[0];
  const sample = rows.slice(headerRow + 1, headerRow + 51);
  const values = (index: number | undefined) =>
    index === undefined ? [] : sample.map((r) => (r[index] ?? "").trim()).filter((s) => s !== "");

  let columnMap: ColumnMap;
  const date = first("date") ?? 0;
  if (first("debit") !== undefined && first("credit") !== undefined) {
    columnMap = { date, amountMode: "split", debit: first("debit")!, credit: first("credit")! };
  } else {
    const amount = first("amount") ?? first("debit") ?? first("credit");
    // A marker column next to the amount ("Д"/"К") means indicator mode.
    const indicator =
      first("indicator") ??
      header.findIndex(
        (_, i) => values(i).length > 0 && values(i).every((v) => parseIndicator(v) !== null),
      );
    columnMap =
      indicator !== undefined && indicator >= 0
        ? { date, amountMode: "indicator", ...(amount === undefined ? {} : { amount }), indicator }
        : { date, amountMode: "signed", ...(amount === undefined ? {} : { amount }) };
  }
  const optional: [keyof ColumnMap, Field][] = [
    ["currency", "currency"],
    ["counterparty", "counterparty"],
    ["counterpartyIban", "counterpartyIban"],
    ["reference", "reference"],
    ["account", "account"],
  ];
  for (const [key, field] of optional) {
    const index = first(field);
    if (index !== undefined) (columnMap as unknown as Record<string, number>)[key] = index;
  }
  if (found.description) columnMap.description = found.description;

  const amountColumns = [columnMap.amount, columnMap.debit, columnMap.credit];
  return {
    headerRow,
    columnMap,
    dateFormat: guessDateFormat(values(date)),
    decimalSep: guessDecimalSep(amountColumns.flatMap(values)),
    defaultCurrency: "EUR",
  };
}

/** An IBAN written above the table (e.g. "Извлечение по сметка BG80..."), if any. */
export function accountHint(
  rows: readonly (readonly string[])[],
  headerRow: number,
): string | null {
  for (const row of rows.slice(0, headerRow)) {
    for (const c of row) {
      const m = /\b([A-Z]{2}\d{2}[A-Z0-9]{11,30})\b/.exec(c.replace(/\s/g, ""));
      if (m) return m[1]!;
    }
  }
  return null;
}
