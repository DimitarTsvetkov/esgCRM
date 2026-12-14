// Plain helpers shared by server pages and client charts (no "use client" here).
import { formatEmissions, type Locale } from "@esg/i18n";

export type EmissionUnit = "kg" | "t";

/** Small footprints read better in kilograms; the page picks one unit for every chart. */
export function emissionsText(kg: number, locale: Locale, unit: EmissionUnit = "t"): string {
  return unit === "kg"
    ? formatEmissions(kg, locale, { unit: "kg", maximumFractionDigits: 0 })
    : formatEmissions(kg, locale);
}

export const SCOPE_COLORS = {
  1: "var(--data-1)",
  2: "var(--data-2)",
  3: "var(--data-3)",
} as const;
