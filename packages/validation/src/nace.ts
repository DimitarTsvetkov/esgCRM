// NACE Rev. 2.1 (Regulation (EU) 2023/137), the EU classification of economic activities.
// Data: data/nace21.json (Eurostat headings). Bulgarian headings (КИД-2025) are not loaded yet:
// `bg` is undefined until they are, and the UI falls back to the English heading.
import data from "../data/nace21.json";

export interface NaceItem {
  code: string;
  level: 1 | 2 | 3 | 4;
  parent: string | null;
  en: string;
  bg?: string;
}

export const NACE_ITEMS = data.items as NaceItem[];
const BY_CODE = new Map(NACE_ITEMS.map((i) => [i.code, i]));

export function getNace(code: string): NaceItem | undefined {
  return BY_CODE.get(code);
}

export function naceLabel(item: NaceItem, locale: "bg" | "en"): string {
  const label = (locale === "bg" ? item.bg : undefined) ?? item.en;
  // Section headings are printed in capitals; show them like the rest.
  return item.level === 1 ? label.charAt(0) + label.slice(1).toLowerCase() : label;
}

/** Codes a company can pick: classes (4 digits) are the most precise level; divisions also allowed. */
export function isSelectableNace(code: string): boolean {
  const item = BY_CODE.get(code);
  return item !== undefined && (item.level === 4 || item.level === 2);
}

/** Search by code prefix ("49.4") or words in the heading, best matches first. */
export function searchNace(query: string, locale: "bg" | "en", limit = 20): NaceItem[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [];
  const words = q.split(/\s+/);
  const scored: Array<[number, NaceItem]> = [];
  for (const item of NACE_ITEMS) {
    if (item.level !== 4 && item.level !== 2) continue;
    const label = naceLabel(item, locale).toLowerCase();
    let score = 0;
    if (item.code === q) score = 100;
    else if (item.code.startsWith(q)) score = 80 - item.code.length;
    else if (words.every((w) => label.includes(w))) score = label.startsWith(words[0]!) ? 50 : 40;
    if (score > 0) scored.push([score, item]);
  }
  return scored
    .sort((a, b) => b[0] - a[0] || a[1].code.localeCompare(b[1].code))
    .slice(0, limit)
    .map(([, i]) => i);
}
