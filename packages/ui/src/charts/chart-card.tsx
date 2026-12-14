"use client";

import { Download, Info, Table2, BarChart3 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "../cn";

export interface ChartTable {
  columns: string[];
  /** Already formatted cells, in the reader's locale. */
  rows: string[][];
}

export interface ChartCardLabels {
  showTable: string;
  showChart: string;
  download: string;
  methodology: string;
  /** Names the table view for screen readers, e.g. "Table". */
  table: string;
}

/** Cells that start like a formula are prefixed so spreadsheets do not run them. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function tableToCsv(table: ChartTable): string {
  return [table.columns, ...table.rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/**
 * Frame for every dashboard chart: title, screen-reader description, methodology note,
 * a "show as table" toggle and a CSV download of the same numbers.
 */
export function ChartCard({
  title,
  description,
  methodology,
  table,
  fileName,
  labels,
  empty,
  className,
  children,
}: {
  title: string;
  description: string;
  methodology?: string;
  table: ChartTable;
  fileName: string;
  labels: ChartCardLabels;
  /** Shown instead of the chart when there is nothing to plot. */
  empty?: string | null;
  className?: string;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();
  const descId = useId();
  const download = () => {
    const blob = new Blob([`\uFEFF${tableToCsv(table)}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const button =
    "inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-primary hover:bg-surface-2";
  return (
    <section
      aria-labelledby={titleId}
      aria-describedby={descId}
      className={cn(
        "flex flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-surface-1 p-5",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="text-base leading-6 font-semibold">
            {title}
          </h2>
          <p id={descId} className="text-sm text-secondary">
            {description}
          </p>
        </div>
        {empty ? null : (
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => setAsTable((v) => !v)}>
              {asTable ? (
                <BarChart3 aria-hidden="true" className="size-3.5" />
              ) : (
                <Table2 aria-hidden="true" className="size-3.5" />
              )}
              {asTable ? labels.showChart : labels.showTable}
            </button>
            <button type="button" className={button} onClick={download}>
              <Download aria-hidden="true" className="size-3.5" />
              {labels.download}
            </button>
          </div>
        )}
      </header>
      {empty ? (
        <p className="py-8 text-center text-sm text-secondary">{empty}</p>
      ) : asTable ? (
        <div
          className="relative overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={`${title}, ${labels.table}`}
        >
          <DataTable table={table} />
        </div>
      ) : (
        // The chart is a picture of the table: screen readers read the same table instead.
        <>
          <div aria-hidden="true">{children}</div>
          <div className="sr-only">
            <DataTable table={table} />
          </div>
        </>
      )}
      {methodology ? (
        <p className="flex items-start gap-1.5 text-xs text-secondary">
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="sr-only">{labels.methodology}: </span>
            {methodology}
          </span>
        </p>
      ) : null}
    </section>
  );
}

/** Colour swatch + name for legends; text stays in text colours, the swatch carries identity. */
export function LegendItem({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value?: string;
}) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-sm"
        style={{ background: color }}
      />
      <span className="text-primary">{label}</span>
      {value ? <span className="ml-auto pl-3 text-secondary tabular-nums">{value}</span> : null}
    </li>
  );
}

function DataTable({ table }: { table: ChartTable }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr>
          {table.columns.map((c, i) => (
            <th
              key={c}
              scope="col"
              className={cn(
                "border-b border-border px-3 py-2 text-xs font-semibold text-secondary uppercase",
                i === 0 ? "text-left" : "text-right",
              )}
            >
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r) => (
          <tr key={r[0]}>
            {r.map((cell, i) =>
              i === 0 ? (
                <th
                  key={i}
                  scope="row"
                  className="border-b border-border px-3 py-2 text-left font-medium"
                >
                  {cell}
                </th>
              ) : (
                <td key={i} className="border-b border-border px-3 py-2 text-right tabular-nums">
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
