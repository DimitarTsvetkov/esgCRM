import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { energyOf } from "./energy";

describe("energyOf", () => {
  it("takes electricity as metered", () => {
    expect(energyOf("electricity.grid", "12500", "kWh", 2025)).toEqual({
      kind: "electricity",
      mwh: new Decimal("12.5"),
      renewable: false,
    });
  });
  it("converts fuels with the net calorific value of their factor", () => {
    const diesel = energyOf("fuel.diesel", "1000", "l", 2025)!;
    expect(diesel.kind).toBe("fuels");
    expect(diesel.renewable).toBe(false);
    // About 36 MJ per litre of diesel: 1,000 l is roughly 10 MWh.
    expect(diesel.mwh.toNumber()).toBeGreaterThan(9.5);
    expect(diesel.mwh.toNumber()).toBeLessThan(10.5);
  });
  it("counts wood as renewable", () => {
    const wood = energyOf("heat.wood", "1", "t", 2025);
    expect(wood?.renewable).toBe(true);
  });
  it("returns null when the energy content is unknown", () => {
    expect(energyOf("nothing", "1", "l", 2025)).toBeNull();
    expect(energyOf("electricity.grid", "1", "l", 2025)).toBeNull();
  });
});
