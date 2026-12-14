import { describe, expect, it } from "vitest";
import { calculateRun } from "./engine";

const year = { periodFrom: "2025-01-01", periodTo: "2025-12-31" };

describe("calculateRun", () => {
  it("records provenance on every line", () => {
    const { lines, factorSets } = calculateRun({
      region: "BG",
      activities: [{ id: "x", category: "fuel.diesel", quantity: "100", unit: "l", ...year }],
    });
    expect(lines[0]).toMatchObject({
      sourceType: "activity",
      sourceId: "x",
      scope: 1,
      method: "activity",
      qualityTier: 2,
      factorId: "bg-nid-2026-v1:fuel.diesel:BG",
      factorSetVersion: 1,
      matchStep: "country",
      measures: "co2e",
    });
    expect(lines[0]?.kgCo2e.toString()).toBe("274.747932");
    expect(factorSets).toEqual([{ id: "bg-nid-2026-v1", version: 1 }]);
  });

  it("never adds market-based Scope 2 to the total", () => {
    const { totals } = calculateRun({
      region: "BG",
      activities: [
        { id: "e", category: "electricity.grid", quantity: "1000", unit: "kWh", ...year },
      ],
    });
    expect(totals.scope2LocationKg.toString()).toBe("195");
    expect(totals.scope2MarketKg.toString()).toBe("371.81");
    expect(totals.totalLocationKg.toString()).toBe("195");
  });

  it("uses the factor year of the activity", () => {
    const { totals } = calculateRun({
      region: "BG",
      activities: [
        {
          id: "e",
          category: "electricity.grid",
          quantity: "1000",
          unit: "kWh",
          periodFrom: "2024-01-01",
          periodTo: "2024-12-31",
        },
      ],
    });
    expect(totals.scope2LocationKg.toString()).toBe("301");
  });

  it("is deterministic", () => {
    const input = {
      region: "BG" as const,
      activities: [{ id: "g", category: "heat.natural_gas", quantity: "10", unit: "m3", ...year }],
    };
    expect(calculateRun(input)).toEqual(calculateRun(input));
  });

  it("scales linearly", () => {
    const run = (q: string) =>
      calculateRun({
        region: "BG",
        activities: [{ id: "p", category: "fuel.petrol", quantity: q, unit: "l", ...year }],
      }).totals.scope1Kg;
    expect(run("300").equals(run("100").times(3))).toBe(true);
  });
});
