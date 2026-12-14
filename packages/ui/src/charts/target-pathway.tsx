"use client";

import { EMISSION_UNITS, formatNumber, type Locale } from "@esg/i18n";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LegendItem } from "./chart-card";
import { emissionsText, type EmissionUnit } from "./shared";
import { TooltipBox } from "./tooltip";
import { useReducedMotion } from "./use-reduced-motion";

export interface PathwayPoint {
  year: number;
  /** Calculated emissions for the year in kg, or null when the year has no footprint. */
  actual: number | null;
  /** Straight-line target in kg, or null outside the target period. */
  target: number | null;
}

const ACTUAL = "var(--data-1)";
const TARGET = "var(--text-secondary)";

/** Actual emissions (solid) against the straight-line reduction target (dashed). */
export function TargetPathway({
  points,
  labels,
  locale,
  unit = "t",
}: {
  points: PathwayPoint[];
  labels: { actual: string; target: string };
  locale: Locale;
  unit?: EmissionUnit;
}) {
  const reduced = useReducedMotion();
  const div = unit === "t" ? 1000 : 1;
  const data = points.map((p) => ({
    year: p.year,
    actual: p.actual === null ? null : p.actual / div,
    target: p.target === null ? null : p.target / div,
  }));
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        <LegendItem color={ACTUAL} label={labels.actual} />
        <li className="flex items-center gap-2 text-sm">
          <svg aria-hidden="true" width="16" height="12" className="shrink-0">
            <line
              x1="0"
              y1="6"
              x2="16"
              y2="6"
              stroke={TARGET}
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </svg>
          <span className="text-primary">{labels.target}</span>
        </li>
      </ul>
      <p className="text-xs text-secondary">{EMISSION_UNITS[unit][locale]}</p>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            accessibilityLayer={false}
            data={data}
            margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
            <XAxis
              dataKey="year"
              tickLine={false}
              axisLine={{ stroke: "var(--chart-grid)" }}
              tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
              interval="equidistantPreserveStart"
              minTickGap={8}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={48}
              domain={[0, "auto"]}
              tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
              tickFormatter={(v: number) => formatNumber(v, locale, { maximumFractionDigits: 1 })}
            />
            <Tooltip
              cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
              content={({ active, label }) => {
                const p = points.find((x) => x.year === Number(label));
                if (!active || !p) return null;
                const rows = [];
                if (p.actual !== null)
                  rows.push({
                    color: ACTUAL,
                    label: labels.actual,
                    value: emissionsText(p.actual, locale, unit),
                  });
                if (p.target !== null)
                  rows.push({
                    color: TARGET,
                    label: labels.target,
                    value: emissionsText(p.target, locale, unit),
                  });
                return <TooltipBox title={String(label)} rows={rows} />;
              }}
            />
            <Line
              type="linear"
              dataKey="target"
              stroke={TARGET}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              connectNulls
              isAnimationActive={!reduced}
            />
            <Line
              type="linear"
              dataKey="actual"
              stroke={ACTUAL}
              strokeWidth={2}
              dot={{ r: 4, fill: ACTUAL, stroke: "var(--surface-1)", strokeWidth: 2 }}
              activeDot={{ r: 5, stroke: "var(--surface-1)", strokeWidth: 2 }}
              connectNulls
              isAnimationActive={!reduced}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
