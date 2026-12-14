// Every message key must exist in both Bulgarian and English, with the same placeholders.
import { describe, expect, it } from "vitest";
import bg from "../messages/bg.json";
import en from "../messages/en.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === "string" ? { ...acc, [key]: v } : { ...acc, ...flatten(v, key) };
  }, {});
}

// ICU arguments only: {name} or {name, plural|select ...}; branch texts like {one day} are not.
const placeholders = (s: string) =>
  [...new Set([...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

describe("message catalogues", () => {
  const flatBg = flatten(bg);
  const flatEn = flatten(en);

  it("have the same keys in Bulgarian and English", () => {
    expect(Object.keys(flatBg).sort()).toEqual(Object.keys(flatEn).sort());
  });

  it("use the same placeholders in both languages", () => {
    for (const key of Object.keys(flatBg)) {
      expect(placeholders(flatBg[key]!), key).toEqual(placeholders(flatEn[key] ?? ""));
    }
  });

  it("have no empty messages", () => {
    for (const [key, value] of Object.entries({ ...flatBg, ...flatEn })) {
      expect(value.trim(), key).not.toBe("");
    }
  });
});
