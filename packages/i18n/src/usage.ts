// Finds which message keys the code uses, so unused keys can be removed.
// Understands next-intl's useTranslations("ns") / getTranslations("ns") bindings (and
// translator(locale) / createTranslator(...) outside React, which bind no namespace) and the stories' t(locale, "key").
// A call with a computed key (t(`types.${x}`) or t(variable)) marks a whole prefix as used.

export interface Usage {
  exact: Set<string>;
  prefixes: Set<string>;
}

const BINDING =
  /const\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations|translator|createTranslator)\(\s*(?:"([\w.]*)"|\{[^}]*namespace:\s*"([\w.]*)"[^}]*\}|[\w.]+)?\s*\)/g;

export function collectUsage(sources: string[]): Usage {
  const exact = new Set<string>();
  const prefixes = new Set<string>();
  const join = (ns: string, key: string) => (ns ? (key ? `${ns}.${key}` : ns) : key);

  for (const src of sources) {
    for (const m of src.matchAll(BINDING)) {
      const name = m[1]!;
      const ns = m[2] ?? m[3] ?? "";
      const call = new RegExp(
        `\\b${name}\\(\\s*(?:"([\\w.]+)"|\`([\\w.]*)\\$\\{|([\\w.!?]+)\\s*[,)])`,
        "g",
      );
      for (const c of src.matchAll(call)) {
        if (c[1]) exact.add(join(ns, c[1]));
        else if (c[2] !== undefined) prefixes.add(join(ns, c[2].replace(/\.$/, "")));
        else prefixes.add(ns); // a variable key: anything in this namespace may be used
      }
    }
    // Stories: t(locale, "a.b.c") and t(l, `roles.${r}`)
    for (const c of src.matchAll(/\bt\(\s*[\w.]+\s*,\s*(?:"([\w.]+)"|`([\w.]*)\$\{)/g)) {
      if (c[1]) exact.add(c[1]);
      else if (c[2] !== undefined) prefixes.add(c[2].replace(/\.$/, ""));
    }
  }
  return { exact, prefixes };
}

export function isUsed(key: string, usage: Usage): boolean {
  if (usage.exact.has(key)) return true;
  for (const p of usage.prefixes) if (p === "" || key === p || key.startsWith(`${p}.`)) return true;
  return false;
}
