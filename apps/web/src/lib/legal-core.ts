/**
 * Legal texts (terms, privacy notice, data processing agreement, sub-processors) are kept as
 * short Markdown in src/content/legal. This file turns them into simple blocks for the page and
 * fills in the operator's details from the environment.
 */

export const LEGAL_PAGES = ["terms", "privacy", "dpa", "subprocessors"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

export function isLegalPage(value: unknown): value is LegalPage {
  return typeof value === "string" && (LEGAL_PAGES as readonly string[]).includes(value);
}

/** Placeholders the texts use, and the environment variable that fills each. */
export const LEGAL_PLACEHOLDERS = {
  OPERATOR_NAME: "SELLER_NAME",
  OPERATOR_EIK: "SELLER_EIK",
  OPERATOR_ADDRESS: "SELLER_ADDRESS",
  CONTACT_EMAIL: "LEGAL_CONTACT_EMAIL",
} as const;
export type LegalPlaceholder = keyof typeof LEGAL_PLACEHOLDERS;

export function legalValues(env: Record<string, string | undefined> = process.env) {
  const out: Partial<Record<LegalPlaceholder, string>> = {};
  for (const [key, name] of Object.entries(LEGAL_PLACEHOLDERS) as [LegalPlaceholder, string][]) {
    const v = env[name]?.trim();
    if (v) out[key] = v;
  }
  return out;
}

/** Placeholders that the environment does not fill yet (the launch check refuses these). */
export function missingLegalValues(env: Record<string, string | undefined> = process.env) {
  const values = legalValues(env);
  return (Object.keys(LEGAL_PLACEHOLDERS) as LegalPlaceholder[]).filter((k) => !values[k]);
}

/** Replaces {{NAME}}; an unfilled one stays visible as [NAME] so nobody mistakes it for final text. */
export function fillPlaceholders(text: string, values: Partial<Record<LegalPlaceholder, string>>) {
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (_, key: string) => {
    const v = values[key as LegalPlaceholder];
    return v ?? `[${key}]`;
  });
}

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "link"; text: string; href: string };

export type Block =
  | { kind: "h2"; id: string; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; parts: Inline[] }
  | { kind: "ul"; items: Inline[][] };

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index;
    if (at > last) parts.push({ kind: "text", text: text.slice(last, at) });
    if (m[1] !== undefined) parts.push({ kind: "strong", text: m[1] });
    else if (m[2] !== undefined && m[3] !== undefined) {
      // Only site-relative links, mailto and https: never javascript: or other schemes.
      const href = m[3];
      if (/^(\/|https:\/\/|mailto:)/.test(href)) parts.push({ kind: "link", text: m[2], href });
      else parts.push({ kind: "text", text: m[2] });
    }
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

function slug(text: string, used: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .replace(/^[0-9.]+\s*/, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "section";
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id);
  return id;
}

/** A small Markdown subset: ## and ### headings, paragraphs, "- " lists, **bold** and links. */
export function parseLegal(markdown: string): Block[] {
  const blocks: Block[] = [];
  const used = new Set<string>();
  let para: string[] = [];
  let list: Inline[][] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", parts: parseInline(para.join(" ")) });
    para = [];
    if (list) blocks.push({ kind: "ul", items: list });
    list = null;
  };
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith("### ")) {
      flush();
      blocks.push({ kind: "h3", text: line.slice(4) });
    } else if (line.startsWith("## ")) {
      flush();
      const text = line.slice(3);
      blocks.push({ kind: "h2", id: slug(text, used), text });
    } else if (line.startsWith("- ")) {
      if (para.length) {
        blocks.push({ kind: "p", parts: parseInline(para.join(" ")) });
        para = [];
      }
      (list ??= []).push(parseInline(line.slice(2)));
    } else if (list && raw.startsWith("  ")) {
      // continuation of the last list item
      const lastItem = list[list.length - 1];
      if (lastItem) lastItem.push({ kind: "text", text: " " }, ...parseInline(line));
    } else {
      if (list) {
        blocks.push({ kind: "ul", items: list });
        list = null;
      }
      para.push(line);
    }
  }
  flush();
  return blocks;
}
