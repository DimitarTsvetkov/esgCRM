import data from "./vs-2026.json";
import type { Catalogue, Datapoint, Section } from "./types";

export * from "./types";
export * from "./values";

/** The Voluntary Standard Basic Module (Delegated Regulation (EU) 2026/1560, Annex I). */
export const VS_2026 = data as Catalogue;

const BY_CODE = new Map<string, { section: Section; datapoint: Datapoint }>();
for (const section of VS_2026.sections) {
  for (const datapoint of section.datapoints) BY_CODE.set(datapoint.code, { section, datapoint });
}

export function getSection(code: string): Section | undefined {
  return VS_2026.sections.find((s) => s.code === code);
}

export function getDatapoint(code: string): Datapoint | undefined {
  return BY_CODE.get(code)?.datapoint;
}

/** Label in the given language. */
export function label(
  item: { en: string; bg: string } | { label_en: string; label_bg: string },
  locale: "bg" | "en",
): string {
  if ("label_en" in item) return locale === "bg" ? item.label_bg : item.label_en;
  return locale === "bg" ? item.bg : item.en;
}
