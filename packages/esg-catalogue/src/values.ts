// What an answer looks like, how it is checked, and when a section counts as done.
// Values are stored as JSON. Numbers stay decimal strings so nothing is lost to floating point.
import Decimal from "decimal.js";
import type { Column, Datapoint, Section } from "./types";

export type Cell = string | boolean;
/** One table row. Fixed-row tables carry the row key in `_row`. */
export type TableRow = Record<string, Cell>;
export type AnswerValue = string | TableRow[];

/** Stored answer status. "omitted" is the Annex I para 22 exemption (e.g. trade secrets). */
export const ANSWER_STATUSES = ["draft", "complete", "not_applicable", "omitted"] as const;
export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

export type ValidationError =
  | "required"
  | "not_a_number"
  | "negative"
  | "not_an_integer"
  | "percent_range"
  | "too_long"
  | "not_a_url"
  | "unknown_option"
  | "bad_table";

export type Parsed =
  { ok: true; value: AnswerValue | null } | { ok: false; error: ValidationError };

const MAX_TEXT = 2000;
const MAX_LONGTEXT = 8000;
const MAX_ROWS = 200;
const DECIMAL = /^\d+(\.\d+)?$/;

/** Accepts "1 234,5" or "1234.5" (Bulgarian and English typing) and returns "1234.5". */
export function normaliseNumber(raw: string): string | null {
  const s = raw.trim().replace(/[\s\u00a0\u202f]/g, "");
  if (!s) return null;
  // One comma and no dot: a decimal comma. Otherwise commas are thousands separators.
  const n = /^[^.]*,[^,.]*$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  return n;
}

function parseNumberLike(raw: string, kind: "number" | "integer" | "percent"): Parsed {
  const n = normaliseNumber(raw);
  if (n === null) return { ok: true, value: null };
  if (n.startsWith("-")) return { ok: false, error: "negative" };
  if (!DECIMAL.test(n)) return { ok: false, error: "not_a_number" };
  const d = new Decimal(n);
  if (kind === "integer" && !d.isInteger()) return { ok: false, error: "not_an_integer" };
  if (kind === "percent" && d.greaterThan(100)) return { ok: false, error: "percent_range" };
  return { ok: true, value: d.toFixed() };
}

function optionsOf(dp: Datapoint, column?: Column): readonly string[] {
  return (column ? column.options : dp.options) ?? [];
}

function parseCell(dp: Datapoint, column: Column, raw: unknown): Cell | null | ValidationError {
  if (column.type === "bool") return raw === true || raw === "true" || raw === "on";
  if (typeof raw !== "string" || raw.trim() === "") return null;
  if (column.type === "number") {
    const p = parseNumberLike(raw, "number");
    return p.ok ? (p.value as string | null) : p.error;
  }
  if (column.type === "select") {
    return optionsOf(dp, column).includes(raw) ? raw : "unknown_option";
  }
  return raw.trim().length > MAX_TEXT ? "too_long" : raw.trim();
}

function parseTable(dp: Datapoint, raw: unknown): Parsed {
  if (!Array.isArray(raw) || raw.length > MAX_ROWS) return { ok: false, error: "bad_table" };
  const columns = dp.columns ?? [];
  const fixed = dp.rows?.map((r) => r.key);
  const rows: TableRow[] = [];
  for (const input of raw as unknown[]) {
    if (typeof input !== "object" || input === null) return { ok: false, error: "bad_table" };
    const source = input as Record<string, unknown>;
    const row: TableRow = {};
    if (fixed) {
      const key = source._row;
      if (typeof key !== "string" || !fixed.includes(key)) return { ok: false, error: "bad_table" };
      row._row = key;
    }
    for (const column of columns) {
      const cell = parseCell(dp, column, source[column.key]);
      if (cell === null) continue;
      if (typeof cell === "string" && isError(cell)) return { ok: false, error: cell };
      row[column.key] = cell;
    }
    // Drop free rows left completely empty (e.g. a row the person added and did not fill).
    const filled = Object.entries(row).some(([k, v]) => k !== "_row" && v !== "" && v !== false);
    if (fixed || filled) rows.push(row);
  }
  if (fixed) {
    const keys = rows.map((r) => r._row);
    if (new Set(keys).size !== keys.length) return { ok: false, error: "bad_table" };
  }
  return { ok: true, value: rows.length ? rows : null };
}

const ERRORS = new Set<string>([
  "required",
  "not_a_number",
  "negative",
  "not_an_integer",
  "percent_range",
  "too_long",
  "not_a_url",
  "unknown_option",
  "bad_table",
]);
function isError(value: string): value is ValidationError {
  return ERRORS.has(value);
}

/** Checks and normalises what a person entered. `null` means "nothing entered". */
export function parseAnswer(dp: Datapoint, raw: unknown): Parsed {
  if (dp.type === "table") return parseTable(dp, raw);
  if (raw == null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "not_a_number" };
  switch (dp.type) {
    case "number":
    case "integer":
    case "percent":
      return parseNumberLike(raw, dp.type);
    case "yesno":
      if (!raw) return { ok: true, value: null };
      return raw === "yes" || raw === "no"
        ? { ok: true, value: raw }
        : { ok: false, error: "unknown_option" };
    case "select":
      if (!raw) return { ok: true, value: null };
      return optionsOf(dp).includes(raw)
        ? { ok: true, value: raw }
        : { ok: false, error: "unknown_option" };
    case "url": {
      const s = raw.trim();
      if (!s) return { ok: true, value: null };
      try {
        const url = new URL(s);
        if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("scheme");
        return { ok: true, value: url.toString() };
      } catch {
        return { ok: false, error: "not_a_url" };
      }
    }
    default: {
      const s = raw.trim();
      if (!s) return { ok: true, value: null };
      return s.length > (dp.type === "longtext" ? MAX_LONGTEXT : MAX_TEXT)
        ? { ok: false, error: "too_long" }
        : { ok: true, value: s };
    }
  }
}

/** Whether a (parsed) value fully answers the datapoint. */
export function isComplete(dp: Datapoint, value: AnswerValue | null): boolean {
  if (value == null) return false;
  if (dp.type !== "table") return typeof value === "string" && value !== "";
  if (!Array.isArray(value)) return false;
  const required = (dp.columns ?? []).filter((c) => c.required).map((c) => c.key);
  if (dp.rows) {
    // Fixed rows: every row present and every required cell filled.
    return dp.rows.every((r) => {
      const row = value.find((v) => v._row === r.key);
      return row != null && required.every((k) => row[k] !== undefined && row[k] !== "");
    });
  }
  return (
    value.length > 0 &&
    value.every((row) => required.every((k) => row[k] !== undefined && row[k] !== ""))
  );
}

/** The status to store for a saved value. */
export function statusFor(dp: Datapoint, value: AnswerValue | null): AnswerStatus {
  return isComplete(dp, value) ? "complete" : "draft";
}

export interface StoredAnswer {
  status: AnswerStatus;
  value: AnswerValue | null;
}

export type DatapointState = "complete" | "not_applicable" | "omitted" | "draft" | "empty";

export function stateOf(answer: StoredAnswer | undefined): DatapointState {
  if (!answer) return "empty";
  return answer.status;
}

/**
 * Whether a datapoint must be answered for the section to be complete. Conditional datapoints
 * ("if applicable") and, for undertakings with 10 or fewer employees, the voluntary ones are
 * not required.
 */
export function isRequired(dp: Datapoint, opts: { small: boolean }): boolean {
  if (dp.conditional) return false;
  if (dp.smallVoluntary && opts.small) return false;
  return true;
}

export interface Progress {
  required: number;
  done: number;
  /** Datapoints saved but not complete (including optional ones). */
  drafts: number;
}

export function sectionProgress(
  section: Section,
  answers: ReadonlyMap<string, StoredAnswer>,
  opts: { small: boolean },
): Progress {
  let required = 0;
  let done = 0;
  let drafts = 0;
  for (const dp of section.datapoints) {
    const state = stateOf(answers.get(dp.code));
    if (state === "draft") drafts += 1;
    if (!isRequired(dp, opts)) continue;
    required += 1;
    if (state === "complete" || state === "not_applicable" || state === "omitted") done += 1;
  }
  return { required, done, drafts };
}

/** Annex I applies the 10-employee relief by headcount or FTE, whichever the company reports. */
export function isSmallUndertaking(employees: string | number | null | undefined): boolean {
  if (employees == null || employees === "") return false;
  const d = new Decimal(employees);
  return d.lessThanOrEqualTo(10);
}

/** Accident rate per 200,000 hours worked (about 100 full-time employees in a year). */
export const ACCIDENT_RATE_BASIS_HOURS = 200_000;

export function accidentRate(accidents: string, hoursWorked: string): string | null {
  const h = new Decimal(hoursWorked);
  if (h.lessThanOrEqualTo(0)) return null;
  return new Decimal(accidents)
    .times(ACCIDENT_RATE_BASIS_HOURS)
    .dividedBy(h)
    .toDecimalPlaces(2)
    .toFixed();
}
