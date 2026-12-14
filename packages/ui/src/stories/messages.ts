// Stories use the app's real BG/EN messages, so layouts are checked with real string lengths.
import bg from "@esg/i18n/messages/bg.json";
import en from "@esg/i18n/messages/en.json";

type Tree = { [key: string]: string | Tree };
const catalogues: Record<string, Tree> = { bg, en };

/** Looks up "a.b.c" in the chosen language and fills {placeholders}. */
export function t(locale: string, key: string, values: Record<string, string> = {}): string {
  const found = key
    .split(".")
    .reduce<string | Tree | undefined>(
      (node, part) => (typeof node === "object" ? node[part] : undefined),
      catalogues[locale] ?? bg,
    );
  if (typeof found !== "string") return key;
  return found.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? `{${name}}`);
}
