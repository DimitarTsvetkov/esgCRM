import { describe, expect, it } from "vitest";
import { parseActivity, parseQuantity } from "./activity-input";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const valid = {
  activityType: "fuel.diesel",
  quantity: "1 234,5",
  unit: "l",
  periodFrom: "2025-03-01",
  periodTo: "2025-03-31",
};

describe("parseQuantity", () => {
  it("reads Bulgarian and English number formats", () => {
    expect(parseQuantity("1 234,5")).toBe("1234.5");
    expect(parseQuantity("1234.50")).toBe("1234.50");
    expect(parseQuantity("007")).toBe("7");
  });
  it("refuses zero, negatives and text", () => {
    for (const v of ["0", "-5", "abc", "", "1,2,3"]) expect(parseQuantity(v)).toBeNull();
  });
});

describe("parseActivity", () => {
  it("accepts a valid quantity and maps it to its category", () => {
    const r = parseActivity(form({ ...valid, activityType: "heat.wood", unit: "kg" }));
    expect(r.ok && r.value).toMatchObject({
      activityType: "heat.wood",
      categoryCode: "heat.other_fuels",
      quantity: "1234.5",
    });
  });
  it("refuses a unit the factor cannot convert (LPG in litres)", () => {
    const r = parseActivity(form({ ...valid, activityType: "fuel.lpg_vehicle" }));
    expect(!r.ok && r.errors.unit).toBe("unit");
  });
  it("checks the period", () => {
    const back = parseActivity(form({ ...valid, periodTo: "2025-02-01" }));
    expect(!back.ok && back.errors.periodTo).toBe("periodOrder");
    const long = parseActivity(
      form({ ...valid, periodFrom: "2024-01-01", periodTo: "2025-01-01" }),
    );
    expect(!long.ok && long.errors.periodTo).toBe("periodLength");
    const bad = parseActivity(form({ ...valid, periodFrom: "2025-02-30" }));
    expect(!bad.ok && bad.errors.periodFrom).toBe("date");
  });
  it("refuses unknown types and malformed ids", () => {
    const r = parseActivity(form({ ...valid, activityType: "flights", transactionId: "x" }));
    expect(!r.ok && r.errors).toMatchObject({ activityType: "type", form: "generic" });
  });
});
