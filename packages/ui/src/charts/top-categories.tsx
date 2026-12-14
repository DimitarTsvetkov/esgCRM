"use client";

import { formatEmissions, formatPercent, type Locale } from "@esg/i18n";
import { LegendItem } from "./chart-card";
import { emissionsText, SCOPE_COLORS, type EmissionUnit } from "./shared";
import { useReducedMotion } from "./use-reduced-motion";

export interface CategoryBar {
  label: string;
  /** null for the "Other" bar that folds several scopes together. */
  scope: 1 | 2 | 3 | null;
  kg: number;
}

/**
 * Largest categories, sorted, coloured by the scope they count in. Plain HTML bars with the
 * name above and the value at the end, so long Bulgarian names fit on a phone too.
 */
export function TopCategories({
  bars,
  scopeLabels,
  otherColor = "var(--border-strong)",
  locale,
  unit = "t",
}: {
  bars: CategoryBar[];
  scopeLabels: Record<1 | 2 | 3, string>;
  otherColor?: string;
  locale: Locale;
  unit?: EmissionUnit;
}) {
  const reduced = useReducedMotion();
  const color = (b: CategoryBar) => (b.scope ? SCOPE_COLORS[b.scope] : otherColor);
  const scopes = ([1, 2, 3] as const).filter((s) => bars.some((b) => b.scope === s));
  const max = Math.max(...bars.map((b) => b.kg), 0);
  const total = bars.reduce((a, b) => a + b.kg, 0);
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {scopes.map((s) => (
          <LegendItem key={s} color={SCOPE_COLORS[s]} label={scopeLabels[s]} />
        ))}
      </ul>
      <ol className="flex flex-col gap-3">
        {bars.map((b) => (
          <li
            key={b.label}
            className="group flex flex-col gap-1"
            title={`${b.label}: ${formatEmissions(b.kg, locale, { unit: "kg", maximumFractionDigits: 0 })}`}
          >
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-primary">{b.label}</span>
              <span className="shrink-0 text-secondary tabular-nums">
                {emissionsText(b.kg, locale, unit)} ·{" "}
                {formatPercent(total > 0 ? b.kg / total : 0, locale, { maximumFractionDigits: 0 })}
              </span>
            </div>
            <div className="h-5 w-full">
              <div
                className={`h-full rounded-r group-hover:opacity-80 ${reduced ? "" : "transition-[width] duration-500"}`}
                style={{
                  width: `${max > 0 ? Math.max((b.kg / max) * 100, 0.5) : 0}%`,
                  background: color(b),
                }}
              />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
