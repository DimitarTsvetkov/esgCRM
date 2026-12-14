// Shared shapes for bank statement imports (docs/plan/04-data-model.md §2).

export type Direction = "in" | "out";
export type DecimalSep = "," | ".";
export const DATE_FORMATS = [
  "dd.MM.yyyy",
  "dd/MM/yyyy",
  "dd-MM-yyyy",
  "yyyy-MM-dd",
  "MM/dd/yyyy",
  "dd.MM.yy",
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/**
 * How the amount and its direction are written:
 * - signed: one amount column, negative means money out;
 * - split: separate debit (out) and credit (in) columns;
 * - indicator: one positive amount column plus a debit/credit marker column.
 */
export type AmountMode = "signed" | "split" | "indicator";

/** Zero-based column indexes. Optional fields may be left out. */
export interface ColumnMap {
  date: number;
  amountMode: AmountMode;
  amount?: number;
  debit?: number;
  credit?: number;
  indicator?: number;
  currency?: number;
  description?: number[];
  counterparty?: number;
  counterpartyIban?: number;
  reference?: number;
  account?: number;
}

export interface TableTemplate {
  headerRow: number;
  columnMap: ColumnMap;
  dateFormat: DateFormat;
  decimalSep: DecimalSep;
  /** Used when the file has no currency column. */
  defaultCurrency: string;
}

export interface ParsedTransaction {
  /** 1-based row (or entry) number in the file, for messages. */
  row: number;
  bookedAt: string;
  /** Positive decimal as a string, e.g. "120.5". */
  amount: string;
  direction: Direction;
  currency: string;
  /** Converted with the fixed BGN rate or unchanged for EUR; null when a rate is needed. */
  amountEur: string | null;
  description: string | null;
  counterpartyName: string | null;
  counterpartyIban: string | null;
  reference: string | null;
  accountRef: string | null;
}

export type RowErrorReason =
  | "date_missing"
  | "date_invalid"
  | "amount_missing"
  | "amount_invalid"
  | "direction_unknown"
  | "currency_invalid";

export interface RowError {
  row: number;
  reason: RowErrorReason;
  /** The row as it appeared in the file, joined with " | ", cut to 500 characters. */
  raw: string;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  errors: RowError[];
  /** Data rows looked at (empty and summary rows not counted). */
  total: number;
}
