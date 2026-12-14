import type { Locale } from "./format";

/** Picks the label for a locale from a database row with name_bg / name_en columns. */
export function localized<T extends { name_bg: string; name_en: string }>(
  row: T,
  locale: Locale,
): string {
  return locale === "bg" ? row.name_bg : row.name_en;
}
