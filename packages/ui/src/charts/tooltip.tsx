"use client";

import type { ReactNode } from "react";

/** Tooltip body in the app's surface and text colours (never the series colour for text). */
export function TooltipBox({
  title,
  rows,
}: {
  title: string;
  rows: { color: string; label: string; value: string }[];
}) {
  return (
    <div className="min-w-44 rounded-md border border-border bg-surface-1 px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-semibold text-primary">{title}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ background: r.color }}
            />
            <span className="text-secondary">{r.label}</span>
            <span className="ml-auto pl-3 font-medium text-primary tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type { ReactNode };
