// Builds src/vs-2026.json from vs-2026.yaml (the app imports the JSON; YAML is the source).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { catalogueSchema } from "../src/types";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export function buildCatalogueJson(): string {
  const parsed = catalogueSchema.parse(parse(readFileSync(here("../vs-2026.yaml"), "utf8")));
  return JSON.stringify(parsed, null, 2) + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(here("../src/vs-2026.json"), buildCatalogueJson());
  console.log("✓ src/vs-2026.json written");
}
