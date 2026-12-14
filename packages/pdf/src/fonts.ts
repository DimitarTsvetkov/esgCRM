// Inter, inlined as base64 so the PDF renderer never needs the network.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

export function fontFaces(): string {
  // Resolved from the running app (or this package in tests), both of which depend on the font.
  const require = createRequire(join(process.cwd(), "index.js"));
  const file = (name: string) =>
    readFileSync(require.resolve(`@fontsource-variable/inter/files/${name}`)).toString("base64");
  return ["latin", "latin-ext", "cyrillic"]
    .map(
      (subset) =>
        `@font-face{font-family:"Inter Passport";font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${file(`inter-${subset}-wght-normal.woff2`)}) format("woff2");}`,
    )
    .join("\n");
}
