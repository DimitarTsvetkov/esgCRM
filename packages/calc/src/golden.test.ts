// Golden datasets: fictional companies with hand-calculated results (packages/calc/__golden__).
// Tolerance ±0.5% on totals and lines, exact on line counts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { calculateRun, type RunInput } from "./engine";

const GOLDEN_DIR = fileURLToPath(new URL("../__golden__", import.meta.url));
const TOLERANCE = new Decimal("0.005");

interface Expected {
  lineCount: number;
  unfactoredCount: number;
  totals: Record<string, string>;
  lines: Record<string, string>;
  unfactored: Array<{ sourceId: string; reason: string }>;
}

function within(actual: Decimal, expected: string): boolean {
  const e = new Decimal(expected);
  if (e.isZero()) return actual.isZero();
  return actual.minus(e).abs().dividedBy(e.abs()).lessThanOrEqualTo(TOLERANCE);
}

const datasets = readdirSync(GOLDEN_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

describe.each(datasets)("golden dataset %s", (name) => {
  const dir = join(GOLDEN_DIR, name);
  const input = JSON.parse(readFileSync(join(dir, "activities.json"), "utf8")) as RunInput;
  const expected = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Expected;
  const result = calculateRun(input);

  it("has exactly the expected lines and unfactored items", () => {
    expect(result.lines).toHaveLength(expected.lineCount);
    expect(result.unfactored).toHaveLength(expected.unfactoredCount);
    expect(result.unfactored.map(({ sourceId, reason }) => ({ sourceId, reason }))).toEqual(
      expected.unfactored,
    );
  });

  it("matches every line within 0.5%", () => {
    for (const line of result.lines) {
      const id = line.scope === 2 ? `${line.sourceId}:${line.scope2Method}` : line.sourceId;
      const want = expected.lines[id];
      expect(want, `no expected value for ${id}`).toBeDefined();
      expect(within(line.kgCo2e, want as string), `${id}: ${line.kgCo2e} vs ${want}`).toBe(true);
    }
  });

  it("matches the totals within 0.5%", () => {
    for (const [key, want] of Object.entries(expected.totals)) {
      const actual = result.totals[key as keyof typeof result.totals];
      expect(within(actual, want), `${key}: ${actual} vs ${want}`).toBe(true);
    }
  });
});
