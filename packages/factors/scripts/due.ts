// Lists factor sources for which a newer edition should be out.
//   pnpm factors:due                  as of today
//   pnpm factors:due --today=2027-06-01
//   pnpm factors:due --markdown       output for the monthly CI issue
import { dueSources } from "../src/sources";

const arg = process.argv.find((a) => a.startsWith("--today="));
const today = arg ? arg.slice("--today=".length) : new Date().toISOString().slice(0, 10);
const due = dueSources(today);

if (process.argv.includes("--markdown")) {
  console.log(
    due
      .map(
        ({ source, expectedFrom }) =>
          `- [ ] **${source.name}** (${source.publisher}): we hold "${source.currentEdition}"; a new edition was expected from ${expectedFrom}. Check ${source.homepage} and follow packages/factors/UPDATING.md.`,
      )
      .join("\n"),
  );
} else if (due.length === 0) {
  console.log(`✓ All factor sources are current as of ${today}.`);
} else {
  for (const { source, expectedFrom } of due)
    console.log(`• ${source.id}: new edition expected since ${expectedFrom} (${source.homepage})`);
}
process.exitCode = 0;
