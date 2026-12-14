// Loads the glossary and checks message catalogues against it.
import { readFileSync } from "node:fs";
import { parse } from "yaml";

export interface GlossaryTerm {
  en: string;
  bg: string;
  avoid_bg?: string[];
  avoid_en?: string[];
  note?: string;
}

export interface Glossary {
  terms: GlossaryTerm[];
  forbidden_claims: { en: string[]; bg: string[] };
}

export function loadGlossary(path = new URL("../glossary.yaml", import.meta.url)): Glossary {
  return parse(readFileSync(path, "utf8")) as Glossary;
}

type Tree = { [key: string]: string | Tree };

export function flattenMessages(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === "string" ? { ...acc, [key]: v } : { ...acc, ...flattenMessages(v, key) };
  }, {});
}

export interface GlossaryIssue {
  locale: "bg" | "en";
  key: string;
  found: string;
  use: string;
}

/** Finds discouraged variants and forbidden claims in a catalogue. */
export function checkAgainstGlossary(
  glossary: Glossary,
  locale: "bg" | "en",
  messages: Record<string, string>,
): GlossaryIssue[] {
  const rules: Array<{ avoid: string; use: string }> = [
    ...glossary.terms.flatMap((t) =>
      (locale === "bg" ? (t.avoid_bg ?? []) : (t.avoid_en ?? [])).map((avoid) => ({
        avoid,
        use: locale === "bg" ? t.bg : t.en,
      })),
    ),
    ...glossary.forbidden_claims[locale].map((avoid) => ({
      avoid,
      use: "a self-declared, VSME-aligned wording (see CLAUDE.md rule 7)",
    })),
  ];
  const issues: GlossaryIssue[] = [];
  for (const [key, text] of Object.entries(messages)) {
    const lower = text.toLocaleLowerCase(locale);
    for (const { avoid, use } of rules) {
      if (lower.includes(avoid.toLocaleLowerCase(locale)))
        issues.push({ locale, key, found: avoid, use });
    }
  }
  return issues;
}
