// How a stored answer reads in a report: the same text in the PDF and the Excel file.
import {
  label,
  type AnswerValue,
  type Column,
  type Datapoint,
  type TableRow,
} from "@esg/catalogue";
import { formatMoney, formatNumber, formatPercent, type Locale } from "@esg/i18n";
import { t } from "./messages";

/** Units as they should be printed. */
export function unitText(unit: string | undefined): string {
  if (!unit) return "";
  return unit.replace("CO2e", "CO₂e").replace(/^m3$/, "m³");
}

function numberText(value: string, unit: string | undefined, locale: Locale): string {
  if (unit === "EUR") return formatMoney(value, locale);
  const n = formatNumber(value, locale, { maximumFractionDigits: 3 });
  return unit ? `${n}\u00a0${unitText(unit)}` : n;
}

function optionText(dp: Datapoint, option: string, locale: Locale): string {
  const labels = dp.option_labels?.[option];
  return labels ? label(labels, locale) : option;
}

/** One scalar answer (anything but a table) as text. */
export function scalarText(dp: Datapoint, value: string, locale: Locale): string {
  switch (dp.type) {
    case "number":
    case "integer":
      return numberText(value, dp.unit, locale);
    case "percent":
      return formatPercent(Number(value) / 100, locale, { maximumFractionDigits: 2 });
    case "yesno":
      return t(locale, `vsmeReport.yesno.${value === "yes" ? "yes" : "no"}`);
    case "select":
      return optionText(dp, value, locale);
    default:
      return value;
  }
}

/** One table cell as text. Empty cells are "". */
export function cellText(
  dp: Datapoint,
  column: Column,
  cell: TableRow[string] | undefined,
  locale: Locale,
): string {
  if (cell === undefined || cell === "") return "";
  if (column.type === "bool") return cell === true ? t(locale, "vsmeReport.yesno.yes") : "";
  if (typeof cell !== "string") return "";
  if (column.type === "number") return numberText(cell, column.unit, locale);
  if (column.type === "select") return optionText(dp, cell, locale);
  return cell;
}

export interface TableView {
  /** First header is the row label column when the table has fixed rows. */
  headers: string[];
  rows: Array<{ key: string | null; label: string | null; cells: string[] }>;
}

/** A table answer laid out for printing: fixed rows always appear, in catalogue order. */
export function tableView(dp: Datapoint, value: AnswerValue | null, locale: Locale): TableView {
  const columns = dp.columns ?? [];
  const given = Array.isArray(value) ? value : [];
  const headers = columns.map((c) => {
    const unit = c.unit ? ` (${unitText(c.unit)})` : "";
    return `${label(c, locale)}${unit}`;
  });
  // Units sit in the header, so cells print bare numbers.
  const cells = (row: TableRow | undefined) =>
    columns.map((c) =>
      row
        ? cellText(dp, { ...c, unit: c.unit === "EUR" ? c.unit : undefined }, row[c.key], locale)
        : "",
    );
  if (dp.rows) {
    return {
      headers: ["", ...headers],
      rows: dp.rows.map((r) => ({
        key: r.key,
        label: label(r, locale),
        cells: cells(given.find((g) => g._row === r.key)),
      })),
    };
  }
  return { headers, rows: given.map((g) => ({ key: null, label: null, cells: cells(g) })) };
}
