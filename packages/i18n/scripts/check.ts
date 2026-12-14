// pnpm i18n:check — fails on missing or extra keys, mismatched placeholders, empty messages,
// glossary violations and keys no code uses.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkAgainstGlossary, flattenMessages, loadGlossary } from "../src/glossary";
import { collectUsage, isUsed } from "../src/usage";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
const bg = flattenMessages(read("packages/i18n/messages/bg.json"));
const en = flattenMessages(read("packages/i18n/messages/en.json"));
const problems: string[] = [];

for (const key of Object.keys(bg)) if (!(key in en)) problems.push(`missing in en.json: ${key}`);
for (const key of Object.keys(en)) if (!(key in bg)) problems.push(`missing in bg.json: ${key}`);

// ICU arguments: {name} or {name, plural|select ...}. Branch texts such as {one day} are not.
const placeholders = (s: string) =>
  [...new Set([...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort().join(",");
for (const key of Object.keys(bg)) {
  if (key in en && placeholders(bg[key]!) !== placeholders(en[key]!)) {
    problems.push(
      `placeholders differ for ${key}: bg {${placeholders(bg[key]!)}} vs en {${placeholders(en[key]!)}}`,
    );
  }
}
for (const [key, v] of [...Object.entries(bg), ...Object.entries(en)]) {
  if (!v.trim()) problems.push(`empty message: ${key}`);
}

const glossary = loadGlossary();
for (const i of [
  ...checkAgainstGlossary(glossary, "bg", bg),
  ...checkAgainstGlossary(glossary, "en", en),
]) {
  problems.push(`${i.locale}.json ${i.key}: uses "${i.found}", use "${i.use}"`);
}

// The questionnaire catalogue (packages/esg-catalogue) carries its own BG/EN text: same rules.
const catalogue = read("packages/esg-catalogue/src/vs-2026.json") as unknown;
const catalogueText = { bg: {} as Record<string, string>, en: {} as Record<string, string> };
(function walk(node: unknown, path: string) {
  if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${path}[${i}]`));
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      const lang = /(^|_)(bg|en)$/.exec(k)?.[2] as "bg" | "en" | undefined;
      if (lang && typeof v === "string") catalogueText[lang][`${path}.${k}`] = v;
      else walk(v, `${path}.${k}`);
    }
  }
})(catalogue, "vs-2026");
for (const lang of ["bg", "en"] as const) {
  for (const i of checkAgainstGlossary(glossary, lang, catalogueText[lang])) {
    problems.push(`catalogue ${i.key}: uses "${i.found}", use "${i.use}"`);
  }
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|mts)$/.test(name) ? [p] : [];
  });
}
const sources = ["apps/web/src", "packages/ui/src", "packages/pdf/src"]
  .flatMap((d) => files(join(root, d)))
  .map((f) => readFileSync(f, "utf8"));
const usage = collectUsage(sources);
for (const key of Object.keys(bg)) if (!isUsed(key, usage)) problems.push(`unused key: ${key}`);

if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`);
  console.error(`\n${problems.length} i18n problem(s).`);
  process.exit(1);
}
console.log(
  `✓ ${Object.keys(bg).length} keys: same in BG and EN, glossary respected, all used; ${Object.keys(catalogueText.bg).length} catalogue texts checked.`,
);
