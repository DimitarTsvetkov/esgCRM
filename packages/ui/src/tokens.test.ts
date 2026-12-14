// WCAG 2.2 AA contrast for every text/background pair the components use, in both themes.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1]!, m[2]!]),
  );
}

const light = block(":root");
const dark = { ...light, ...block(".dark") };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio]. 4.5 for text, 3 for UI parts like borders and focus rings.
const PAIRS: Array<[string, string, number]> = [
  ["text-primary", "surface-0", 4.5],
  ["text-primary", "surface-1", 4.5],
  ["text-primary", "surface-2", 4.5],
  ["text-secondary", "surface-0", 4.5],
  ["text-secondary", "surface-1", 4.5],
  ["text-secondary", "surface-2", 4.5],
  ["on-brand", "brand-600", 4.5],
  ["on-brand", "brand-700", 4.5],
  ["brand-600", "surface-1", 4.5],
  ["brand-600", "brand-50", 4.5],
  ["text-primary", "brand-50", 4.5],
  ["danger-600", "surface-1", 4.5],
  ["danger-600", "danger-50", 4.5],
  ["status-good-text", "surface-1", 4.5],
  ["status-warning-text", "surface-1", 4.5],
  ["status-serious-text", "surface-1", 4.5],
  ["status-critical-text", "surface-1", 4.5],
  ["focus-ring", "surface-0", 3],
  ["focus-ring", "surface-1", 3],
  ["border-strong", "surface-1", 3], // input and control outlines (WCAG 1.4.11)
  ["border-strong", "surface-0", 3],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s theme contrast", (_, theme) => {
  it.each(PAIRS)("%s on %s", (fg, bg, min) => {
    expect(theme[fg], `missing token --${fg}`).toBeDefined();
    expect(theme[bg], `missing token --${bg}`).toBeDefined();
    expect(contrast(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(min);
  });
});
