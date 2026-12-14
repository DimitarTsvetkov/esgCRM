// The passport is printed in one language at a time; labels come from the shared catalogues.
import type { Locale } from "@esg/i18n";
import bg from "@esg/i18n/messages/bg.json";
import en from "@esg/i18n/messages/en.json";

type Tree = { [key: string]: string | Tree };
const catalogues: Record<Locale, Tree> = { bg, en };

/** Looks up "passport.a.b" in the chosen language and fills {placeholders}. */
export function t(
  locale: Locale,
  key: string,
  values: Record<string, string | number> = {},
): string {
  const found = key
    .split(".")
    .reduce<string | Tree | undefined>(
      (node, part) => (typeof node === "object" ? node[part] : undefined),
      catalogues[locale],
    );
  if (typeof found !== "string") throw new Error(`Missing message ${key} (${locale})`);
  return found.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}
