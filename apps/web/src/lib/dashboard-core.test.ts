import { describe, expect, it } from "vitest";
import { relativeChange, summariseLines, type DashboardLine } from "./dashboard-core";

const line = (over: Partial<DashboardLine>): DashboardLine => ({
  category_code: "travel.air",
  scope: 3,
  method: "spend",
  scope2_method: null,
  spend_eur: "100",
  kg_co2e: "10",
  unfactored_reason: null,
  booked_month: "2025-03-01",
  ...over,
});

describe("summariseLines", () => {
  it("sums by month and scope and leaves market-based Scope 2 out", () => {
    const s = summariseLines([
      line({}),
      line({
        booked_month: "2025-03-01",
        scope: 1,
        method: "activity",
        category_code: "fuel.diesel",
        kg_co2e: "5",
      }),
      line({
        scope: 2,
        method: "activity",
        scope2_method: "location",
        category_code: "electricity.grid",
        kg_co2e: "7",
      }),
      line({
        scope: 2,
        method: "activity",
        scope2_method: "market",
        category_code: "electricity.grid",
        kg_co2e: "99",
      }),
    ]);
    expect(s.months[2]).toEqual({ month: 3, s1: 5, s2: 7, s3: 10 });
    expect(s.months[0]).toEqual({ month: 1, s1: 0, s2: 0, s3: 0 });
    expect(s.quality).toEqual({ activityKg: 12, spendKg: 10 });
    expect(s.completeness).toEqual({
      counted: 3,
      notCounted: 0,
      notCountedEur: 0,
      countedEur: 300,
    });
    expect(s.electricityKwh).toBeNull();
  });

  it("adds up electricity bought from location-based lines only", () => {
    const elec = { scope: 2, method: "activity", category_code: "electricity.grid" };
    const s = summariseLines([
      line({ ...elec, scope2_method: "location", quantity: "400", unit: "kWh" }),
      line({ ...elec, scope2_method: "market", quantity: "400", unit: "kWh" }),
      line({ ...elec, scope2_method: "location", quantity: "1.5", unit: "MWh" }),
    ]);
    expect(s.electricityKwh).toBe(1900);
  });

  it("counts lines left out and their euros", () => {
    const s = summariseLines([
      line({}),
      line({ kg_co2e: null, unfactored_reason: "needs_quantity", spend_eur: "240.5" }),
      line({ kg_co2e: null, unfactored_reason: "uncategorised", spend_eur: "9.5" }),
    ]);
    expect(s.completeness).toEqual({
      counted: 1,
      notCounted: 2,
      notCountedEur: 250,
      countedEur: 100,
    });
  });

  it("keeps the top 9 categories and folds the rest into Other", () => {
    const lines = Array.from({ length: 12 }, (_, i) =>
      line({ category_code: `c.${String(i).padStart(2, "0")}`, kg_co2e: String(100 - i) }),
    );
    const s = summariseLines(lines);
    expect(s.categories).toHaveLength(10);
    expect(s.categories[0]).toMatchObject({ code: "c.00", kg: 100, scope: 3 });
    expect(s.categories[9]).toEqual({ code: null, scope: null, kg: 91 + 90 + 89, count: 3 });
  });

  it("shows 10 categories without Other when exactly 10 exist", () => {
    const lines = Array.from({ length: 10 }, (_, i) => line({ category_code: `c.${i}` }));
    expect(summariseLines(lines).categories.every((c) => c.code !== null)).toBe(true);
  });
});

describe("relativeChange", () => {
  it("is negative when emissions fall", () => {
    expect(relativeChange(88, 100)).toBeCloseTo(-0.12);
    expect(relativeChange(10, null)).toBeNull();
    expect(relativeChange(10, 0)).toBeNull();
  });
});
