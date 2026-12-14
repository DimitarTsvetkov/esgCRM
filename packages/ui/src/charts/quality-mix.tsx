"use client";

import { formatPercent, type Locale } from "@esg/i18n";
import { LegendItem } from "./chart-card";
import { emissionsText, type EmissionUnit } from "./shared";

export interface QualityPart {
  key: "activity" | "spend";
  label: string;
  kg: number;
}

const COLORS = { activity: "var(--quality-activity)", spend: "var(--quality-spend)" } as const;
// Label inside the fill: white on the strong step, near-black on the light step (light mode);
// in dark mode the light step (activity) takes near-black and the strong step white.
const INK = {
  activity: "text-white dark:text-[#0b0b0b]",
  spend: "text-[#0b0b0b] dark:text-white",
} as const;

/** Tall segmented bar: the share of emissions from measured quantities vs spend estimates. */
export function QualityMix({
  parts,
  locale,
  unit = "t",
}: {
  parts: QualityPart[];
  locale: Locale;
  unit?: EmissionUnit;
}) {
  const total = parts.reduce((a, p) => a + p.kg, 0);
  const shown = parts.filter((p) => p.kg > 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-7 w-full gap-0.5 overflow-hidden">
        {shown.map((p) => {
          const share = total > 0 ? p.kg / total : 0;
          return (
            <div
              key={p.key}
              className={`flex items-center rounded px-2 text-xs font-semibold ${INK[p.key]}`}
              style={{ width: `${share * 100}%`, background: COLORS[p.key] }}
            >
              {share >= 0.12 ? formatPercent(share, locale, { maximumFractionDigits: 0 }) : null}
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {parts.map((p) => (
          <LegendItem
            key={p.key}
            color={COLORS[p.key]}
            label={p.label}
            value={`${emissionsText(p.kg, locale, unit)} · ${formatPercent(total > 0 ? p.kg / total : 0, locale, { maximumFractionDigits: 0 })}`}
          />
        ))}
      </ul>
    </div>
  );
}
