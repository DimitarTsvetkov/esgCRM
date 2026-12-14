"use client";

import { formatPercent, type Locale } from "@esg/i18n";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { LegendItem } from "./chart-card";
import { emissionsText, SCOPE_COLORS, type EmissionUnit } from "./shared";
import { TooltipBox } from "./tooltip";
import { useReducedMotion } from "./use-reduced-motion";

export interface ScopeSlice {
  scope: 1 | 2 | 3;
  label: string;
  kg: number;
}

/** Split of the total between Scope 1, 2 and 3. Centre shows the total; legend gives values. */
export function ScopeDonut({
  slices,
  locale,
  unit = "t",
  totalLabel,
}: {
  slices: ScopeSlice[];
  locale: Locale;
  unit?: EmissionUnit;
  totalLabel: string;
}) {
  const reduced = useReducedMotion();
  const total = slices.reduce((a, s) => a + s.kg, 0);
  const share = (kg: number) =>
    formatPercent(total > 0 ? kg / total : 0, locale, { maximumFractionDigits: 0 });
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="relative mx-auto aspect-square w-full max-w-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie
              data={slices.filter((s) => s.kg > 0)}
              dataKey="kg"
              nameKey="label"
              rootTabIndex={-1}
              innerRadius="68%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="var(--surface-1)"
              strokeWidth={2}
              isAnimationActive={!reduced}
            >
              {slices
                .filter((s) => s.kg > 0)
                .map((s) => (
                  <Cell key={s.scope} fill={SCOPE_COLORS[s.scope]} />
                ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as ScopeSlice | undefined;
                if (!active || !p) return null;
                return (
                  <TooltipBox
                    title={p.label}
                    rows={[
                      {
                        color: SCOPE_COLORS[p.scope],
                        label: emissionsText(p.kg, locale, unit),
                        value: share(p.kg),
                      },
                    ]}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-secondary">{totalLabel}</span>
          <span className="text-xl font-semibold text-primary">
            {emissionsText(total, locale, unit)}
          </span>
        </div>
      </div>
      <ul className="flex w-full max-w-sm flex-col gap-3">
        {slices.map((s) => (
          <LegendItem
            key={s.scope}
            color={SCOPE_COLORS[s.scope]}
            label={s.label}
            value={`${emissionsText(s.kg, locale, unit)} · ${share(s.kg)}`}
          />
        ))}
      </ul>
    </div>
  );
}
