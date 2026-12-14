// The VSME Basic report as an Excel workbook: one row per value, with the datapoint code, so
// banks, buyers and accountants can load the figures into their own tools. Made from the
// snapshot alone, like the PDF.
import { label, type Datapoint } from "@esg/catalogue";
import { formatDate, type Locale } from "@esg/i18n";
import writeXlsxFile, { type Cell, type Row } from "write-excel-file/node";
import { t } from "./messages";
import { catalogueFor, periodText } from "./vsme";
import type { VsmeDatapoint, VsmeSnapshot } from "./vsme-snapshot";
import { cellText, scalarText, unitText } from "./vsme-values";

export interface VsmeXlsxOptions {
  locale: Locale;
  verifyUrl: string;
  hash: string;
}

const bold = (value: string): Cell => ({ value, fontWeight: "bold" });
/** Numbers go in as numbers so they can be summed; the text form is kept beside them. */
const DECIMAL = /^\d+(\.\d+)?$/;

/** Rows of the "Datapoints" sheet (exported for tests). */
export function datapointRows(snapshot: VsmeSnapshot, locale: Locale): Row[] {
  const x = (key: string) => t(locale, `vsmeReport.xlsx.${key}`);
  const catalogue = catalogueFor(snapshot);
  const answers = new Map(snapshot.datapoints.map((d) => [d.code, d]));
  const header: Row = [
    "section",
    "code",
    "paragraph",
    "question",
    "rowKey",
    "row",
    "columnKey",
    "column",
    "value",
    "text",
    "unit",
    "state",
    "reason",
  ].map((k) => bold(x(`columns.${k}`)));
  const rows: Row[] = [header];
  const state = (a: VsmeDatapoint | undefined) => x(`states.${a?.state ?? "empty"}`);

  const line = (
    sectionCode: string,
    dp: Datapoint,
    a: VsmeDatapoint | undefined,
    parts: {
      rowKey?: string;
      row?: string;
      columnKey?: string;
      column?: string;
      raw?: string;
      text?: string;
      unit?: string | undefined;
    },
  ): Row => [
    sectionCode,
    dp.code,
    dp.para,
    label(dp, locale),
    parts.rowKey ?? null,
    parts.row ?? null,
    parts.columnKey ?? null,
    parts.column ?? null,
    parts.raw === undefined
      ? null
      : DECIMAL.test(parts.raw) && parts.raw.length < 16
        ? { value: Number(parts.raw), type: Number }
        : parts.raw,
    parts.text ?? null,
    parts.unit ? unitText(parts.unit) : null,
    state(a),
    a?.reason ?? null,
  ];

  for (const section of catalogue.sections) {
    for (const dp of section.datapoints) {
      const a = answers.get(dp.code);
      const value =
        a?.state === "not_applicable" || a?.state === "omitted" ? null : (a?.value ?? null);
      if (dp.type !== "table") {
        rows.push(
          line(section.code, dp, a, {
            ...(typeof value === "string" && value !== ""
              ? { raw: value, text: scalarText(dp, value, locale) }
              : {}),
            unit: dp.unit,
          }),
        );
        continue;
      }
      const tableRows = Array.isArray(value) ? value : [];
      const fixed = dp.rows ?? null;
      const ordered = fixed
        ? fixed.map((r) => ({
            key: r.key,
            rowLabel: label(r, locale),
            row: tableRows.find((g) => g._row === r.key),
          }))
        : tableRows.map((row, i) => ({ key: String(i + 1), rowLabel: String(i + 1), row }));
      if (ordered.length === 0 || ordered.every((o) => !o.row)) {
        rows.push(line(section.code, dp, a, {}));
        continue;
      }
      for (const o of ordered) {
        for (const c of dp.columns ?? []) {
          const cell = o.row?.[c.key];
          const raw =
            cell === undefined
              ? undefined
              : typeof cell === "boolean"
                ? cell
                  ? "yes"
                  : "no"
                : cell;
          rows.push(
            line(section.code, dp, a, {
              rowKey: o.key,
              row: o.rowLabel,
              columnKey: c.key,
              column: label(c, locale),
              ...(raw === undefined || raw === ""
                ? {}
                : { raw, text: cellText(dp, { ...c, unit: undefined }, cell, locale) || raw }),
              unit: c.unit,
            }),
          );
        }
      }
    }
  }
  return rows;
}

/** The workbook: "About" (who, when, how to check) and "Datapoints"; "Emissions" when calculated. */
export async function vsmeXlsx(snapshot: VsmeSnapshot, options: VsmeXlsxOptions): Promise<Buffer> {
  const l = options.locale;
  const x = (key: string, values?: Record<string, string | number>) =>
    t(l, `vsmeReport.xlsx.${key}`, values);
  const v = (key: string) => t(l, `vsmeReport.${key}`);
  const about: Row[] = [
    [bold(v("title")), null],
    [v("standard"), null],
    [v("legal"), null],
    [null, null],
    [bold(v("company")), snapshot.company.legalName],
    [bold(v("eik")), snapshot.company.eik],
    [bold(v("nace")), snapshot.company.naceCode],
    [bold(v("period")), periodText(snapshot.period, l)],
    [bold(v("versionLabel")), { value: snapshot.issue.version, type: Number }],
    [bold(v("issued")), formatDate(snapshot.issue.issuedAt, l)],
    [bold(v("validUntil")), formatDate(snapshot.issue.validUntil, l)],
    [bold(v("verify.code")), snapshot.issue.verifyCode],
    [bold(x("verifyPage")), options.verifyUrl],
    [bold(v("verify.hash")), options.hash],
    [bold(x("catalogue")), `${snapshot.catalogue.id} v${snapshot.catalogue.version}`],
    [null, null],
    [{ value: v("disclaimer.text"), wrap: true }, null],
  ];
  const sheets = [
    { sheet: x("sheets.about"), data: about, columns: [{ width: 28 }, { width: 70 }] },
    {
      sheet: x("sheets.datapoints"),
      data: datapointRows(snapshot, l),
      columns: [8, 26, 10, 48, 14, 24, 18, 24, 14, 24, 10, 16, 32].map((width) => ({ width })),
    },
  ];
  if (snapshot.totals) {
    const kg = (value: string): Cell => ({ value: Number(value), type: Number, format: "0.000" });
    sheets.push({
      sheet: x("sheets.emissions"),
      data: [
        [bold(x("emissions.item")), bold(x("emissions.kg"))],
        [t(l, "passport.scopes.scope1"), kg(snapshot.totals.scope1Kg)],
        [t(l, "passport.scopes.scope2"), kg(snapshot.totals.scope2LocationKg)],
        [v("footprint.scope2Market"), kg(snapshot.totals.scope2MarketKg)],
        [t(l, "passport.scopes.scope3"), kg(snapshot.totals.scope3Kg)],
        [bold(v("footprint.total")), kg(snapshot.totals.totalKg)],
        [null, null],
        [bold(t(l, "passport.method.source")), bold(t(l, "passport.method.year"))],
        ...(snapshot.footprint?.factorSets ?? []).map((f): Row => [
          `${f.name} (${f.id})`,
          { value: f.year, type: Number },
        ]),
      ],
      columns: [{ width: 70 }, { width: 18 }],
    });
  }
  return writeXlsxFile(sheets).toBuffer();
}
