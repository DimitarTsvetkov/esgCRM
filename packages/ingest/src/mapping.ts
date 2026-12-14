// Turns table rows (CSV or Excel) into transactions with a template. Browser-safe: the column
// mapper runs this on the preview rows while the user picks columns.
import type Decimal from "decimal.js";
import { parseAmount } from "./amount";
import { normalizeCurrency, toEur } from "./currency";
import { parseDate } from "./date";
import { cleanCell, cleanIban } from "./normalize";
import type {
  Direction,
  ParsedTransaction,
  ParseResult,
  RowError,
  RowErrorReason,
  TableTemplate,
} from "./types";

const OUT_MARKERS = new Set(["D", "DR", "DT", "DEBIT", "Д", "ДТ", "ДЕБИТ", "-", "OUT"]);
const IN_MARKERS = new Set(["C", "CR", "K", "KT", "CREDIT", "К", "КТ", "КРЕДИТ", "+", "IN"]);

/** Reads a debit/credit marker such as "Д", "Кт", "D" or "Credit". */
export function parseIndicator(value: unknown): Direction | null {
  const s = cleanCell(value)?.toUpperCase().replace(/\.$/, "") ?? "";
  if (OUT_MARKERS.has(s)) return "out";
  if (IN_MARKERS.has(s)) return "in";
  return null;
}

const cell = (row: readonly string[], index: number | undefined) =>
  index === undefined ? null : cleanCell(row[index]);

const rawOf = (row: readonly string[]) =>
  row
    .map((c) => (c ?? "").trim())
    .join(" | ")
    .slice(0, 500);

type Amount = { amount: Decimal; direction: Direction } | { error: RowErrorReason } | null;

function readAmount(row: readonly string[], t: TableTemplate): Amount {
  const map = t.columnMap;
  if (map.amountMode === "split") {
    const debitText = cell(row, map.debit);
    const creditText = cell(row, map.credit);
    if (!debitText && !creditText) return null;
    const debit = debitText ? parseAmount(debitText, t.decimalSep) : null;
    const credit = creditText ? parseAmount(creditText, t.decimalSep) : null;
    if ((debitText && !debit) || (creditText && !credit)) return { error: "amount_invalid" };
    if (debit && !debit.isZero()) return { amount: debit.abs(), direction: "out" };
    if (credit && !credit.isZero()) return { amount: credit.abs(), direction: "in" };
    return { amount: debit ?? credit!, direction: "out" };
  }
  const text = cell(row, map.amount);
  if (!text) return null;
  const value = parseAmount(text, t.decimalSep);
  if (!value) return { error: "amount_invalid" };
  if (map.amountMode === "signed") {
    return { amount: value.abs(), direction: value.isNegative() ? "out" : "in" };
  }
  const direction = parseIndicator(cell(row, map.indicator));
  if (!direction) return { error: "direction_unknown" };
  return { amount: value.abs(), direction };
}

/**
 * Applies a template to the data rows below the header. Rows with neither a date nor an amount
 * (blank lines, opening and closing balances, totals) are skipped; zero amounts are skipped too.
 * Every other row becomes a transaction or an error with its reason.
 */
export function applyTemplate(
  rows: readonly (readonly string[])[],
  t: TableTemplate,
  options: { accountRef?: string | null } = {},
): ParseResult {
  const transactions: ParsedTransaction[] = [];
  const errors: RowError[] = [];
  let total = 0;
  const map = t.columnMap;
  for (let i = t.headerRow + 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rowNumber = i + 1;
    const dateText = cell(row, map.date);
    const amount = readAmount(row, t);
    if (!dateText && !amount) continue;
    total++;
    const fail = (reason: RowErrorReason) =>
      errors.push({ row: rowNumber, reason, raw: rawOf(row) });
    if (!dateText) {
      fail("date_missing");
      continue;
    }
    const bookedAt = parseDate(dateText, t.dateFormat);
    if (!bookedAt) {
      // Text lines such as "Общо обороти" or "Opening balance" are not transactions.
      if (!amount || !/\d/.test(dateText)) total--;
      else fail("date_invalid");
      continue;
    }
    if (!amount) {
      fail("amount_missing");
      continue;
    }
    if ("error" in amount) {
      fail(amount.error);
      continue;
    }
    if (amount.amount.isZero()) {
      total--;
      continue;
    }
    const currencyText = cell(row, map.currency);
    const currency = currencyText ? normalizeCurrency(currencyText) : t.defaultCurrency;
    if (!currency) {
      fail("currency_invalid");
      continue;
    }
    const description =
      (map.description ?? [])
        .map((c) => cell(row, c))
        .filter((s): s is string => s !== null)
        .join(" ") || null;
    transactions.push({
      row: rowNumber,
      bookedAt,
      amount: amount.amount.toString(),
      direction: amount.direction,
      currency,
      amountEur: toEur(amount.amount, currency),
      description,
      counterpartyName: cell(row, map.counterparty),
      counterpartyIban:
        map.counterpartyIban === undefined ? null : cleanIban(row[map.counterpartyIban]),
      reference: cell(row, map.reference),
      accountRef:
        (map.account === undefined
          ? null
          : (cleanIban(row[map.account]) ?? cell(row, map.account))) ??
        options.accountRef ??
        null,
    });
  }
  return { transactions, errors, total };
}
