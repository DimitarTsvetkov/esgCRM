import { describe, expect, it } from "vitest";
import { FACTOR_SETS } from "./registry";
import { dueSources, SOURCES } from "./sources";

describe("factor sources", () => {
  it("every factor set has a source entry and every source names real sets", () => {
    const covered = new Set(SOURCES.flatMap((s) => s.setIds));
    for (const set of FACTOR_SETS) expect(covered.has(set.meta.id)).toBe(true);
    const ids = new Set(FACTOR_SETS.map((s) => s.meta.id));
    for (const id of covered) expect(ids.has(id)).toBe(true);
  });

  it("nothing is due right after we updated", () => {
    expect(dueSources("2026-12-12")).toEqual([]);
  });

  it("flags yearly sources once the new edition should be out", () => {
    expect(dueSources("2027-06-15").map((d) => d.source.id)).toEqual([
      "bg-nid",
      "aib-residual-mix",
    ]);
    expect(dueSources("2027-11-02").map((d) => d.source.id)).toEqual([
      "bg-nid",
      "eea-grid",
      "aib-residual-mix",
    ]);
    expect(dueSources("2027-04-30")).toEqual([]);
  });
});
