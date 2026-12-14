"use client";

import { EMISSION_UNITS, formatNumber, type Locale } from "@esg/i18n";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LegendItem } from "./chart-card";
import { emissionsText, SCOPE_COLORS, type EmissionUnit } from "./shared";
import { TooltipBox } from "./tooltip";
import { useReducedMotion } from "./use-reduced-motion";

export interface MonthPoint {
  /** Short month name in the reader's language. */
  label: string;
  s1: number;
  s2: number;
  s3: number;
}

const KEYS = [
  ["s1", 1],
  ["s2", 2],
  ["s3", 3],
] as const;

/** Emissions per month, stacked by scope (kg in; the axis in tonnes or kg, named above it). */
export function StackedMonthly({
  months,
  scopeLabels,
  locale,
  unit = "t",
}: {
  months: MonthPoint[];
  scopeLabels: Record<1 | 2 | 3, string>;
  locale: Locale;
  unit?: EmissionUnit;
}) {
  const reduced = useReducedMotion();
  const div = unit === "t" ? 1000 : 1;
  const data = months.map((m) => ({ ...m, s1: m.s1 / div, s2: m.s2 / div, s3: m.s3 / div }));
  // The top non-zero segment of each month gets the rounded end.
  const topKey = (d: (typeof data)[number]) => (d.s3 > 0 ? "s3" : d.s2 > 0 ? "s2" : "s1");
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {KEYS.map(([, scope]) => (
          <LegendItem key={scope} color={SCOPE_COLORS[scope]} label={scopeLabels[scope]} />
        ))}
      </ul>
      <p className="text-xs text-secondary">{EMISSION_UNITS[unit][locale]}</p>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            accessibilityLayer={false}
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barCategoryGap="20%"
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: "var(--chart-grid)" }}
              tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
              interval="equidistantPreserveStart"
              minTickGap={6}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
              tickFormatter={(v: number) => formatNumber(v, locale, { maximumFractionDigits: 1 })}
            />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload, label }) => {
                const p = payload?.[0]?.payload as MonthPoint | undefined;
                if (!active || !p) return null;
                return (
                  <TooltipBox
                    title={String(label)}
                    rows={KEYS.map(([k, scope]) => ({
                      color: SCOPE_COLORS[scope],
                      label: scopeLabels[scope],
                      value: emissionsText(p[k] * div, locale, unit),
                    }))}
                  />
                );
              }}
            />
            {KEYS.map(([key, scope]) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="scope"
                fill={SCOPE_COLORS[scope]}
                stroke="var(--surface-1)"
                strokeWidth={2}
                maxBarSize={24}
                isAnimationActive={!reduced}
                shape={(props: unknown) => {
                  const { x, y, width, height, fill, payload } = props as {
                    x: number;
                    y: number;
                    width: number;
                    height: number;
                    fill: string;
                    payload: (typeof data)[number];
                  };
                  if (!height || height <= 0) return <g />;
                  const r = topKey(payload) === key ? Math.min(4, height, width / 2) : 0;
                  const path = r
                    ? `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`
                    : `M${x},${y + height} V${y} H${x + width} V${y + height} Z`;
                  return <path d={path} fill={fill} stroke="var(--surface-1)" strokeWidth={2} />;
                }}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
