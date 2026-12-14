import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { checkLock, fingerprint, readLock } from "../scripts/lock";
import {
  citationsFor,
  electricityPerUnit,
  FACTOR_SETS,
  findFactor,
  fuelPerUnit,
  GWP100,
  UnsupportedUnitError,
  type ElectricityFactor,
  type FactorSet,
  type FuelFactor,
} from "./index";

/** IPCC 2006 defaults, the EU-wide fallback. */
function fuel(key: string): FuelFactor {
  const r = findFactor({ key, region: "EU27", year: 2025, setIds: ["ipcc-2006-fuels-v1"] });
  if (!r.found || r.factor.kind !== "fuel") throw new Error(`no fuel factor ${key}`);
  return r.factor;
}

/** Bulgaria's own factors (national inventory). */
function bg(key: string): FuelFactor {
  const r = findFactor({ key, region: "BG", year: 2025 });
  if (!r.found || r.factor.kind !== "fuel" || r.set.meta.id !== "bg-nid-2026-v1")
    throw new Error(`no Bulgarian factor ${key}`);
  return r.factor;
}

function electricity(key: ElectricityFactor["key"], year = 2024): ElectricityFactor {
  const r = findFactor({ key, region: "BG", year });
  if (!r.found || r.factor.kind !== "electricity") throw new Error(`no electricity factor ${key}`);
  return r.factor;
}

describe("source values (copied as printed)", () => {
  it("keeps the IPCC 2006 values for diesel, petrol and natural gas", () => {
    expect(fuel("fuel.diesel")).toMatchObject({
      ncvTjPerGg: "43.0",
      co2KgPerTj: "74100",
      ch4KgPerTj: "3.9",
      n2oKgPerTj: "3.9",
    });
    expect(fuel("fuel.petrol")).toMatchObject({ ncvTjPerGg: "44.3", co2KgPerTj: "69300" });
    expect(fuel("heat.natural_gas")).toMatchObject({ ncvTjPerGg: "48.0", co2KgPerTj: "56100" });
  });

  it("keeps the EEA and AIB electricity values for Bulgaria", () => {
    expect(electricity("electricity.grid.location").gramsPerKwh).toBe("301");
    expect(electricity("electricity.residual_mix").gramsPerKwh).toBe("371.81");
  });

  it("keeps the IPCC GWP100 values", () => {
    expect(GWP100.AR6).toEqual({ co2: "1", ch4Fossil: "29.8", ch4NonFossil: "27.0", n2o: "273" });
    expect(GWP100.AR5.n2o).toBe("265");
  });
});

describe("Bulgarian national inventory values (NID April 2026, year 2024)", () => {
  it("keeps the printed values", () => {
    expect(bg("fuel.diesel")).toMatchObject({
      ncvTjPerGg: "42.027",
      ncvMjPerLitre: "36",
      co2KgPerTj: "74930",
      ch4KgPerTj: "2.45",
      n2oKgPerTj: "4.82",
    });
    expect(bg("fuel.petrol")).toMatchObject({ co2KgPerTj: "71850", ncvMjPerLitre: "32" });
    expect(bg("heat.natural_gas")).toMatchObject({
      co2KgPerTj: "55913.0",
      ncvMjPerM3: "35.026",
      ncvShareOfGcv: "0.9",
    });
    expect(bg("heat.lignite")).toMatchObject({ ncvTjPerGg: "7.020", co2KgPerTj: "99853.0" });
  });

  it("diesel per litre, AR6 = 2.74747932 kg CO2e", () => {
    const f = fuelPerUnit(bg("fuel.diesel"), "l");
    expect(f.co2Kg?.toString()).toBe("2.69748");
    expect(f.kgCo2e.toString()).toBe("2.74747932");
  });

  it("natural gas per gross kWh as billed, AR6 = 0.181729332 kg CO2e", () => {
    expect(fuelPerUnit(bg("heat.natural_gas"), "kWh_gcv").kgCo2e.toString()).toBe("0.181729332");
  });

  it("natural gas per m3 at 20 °C, AR6 = 1.9645838218 kg CO2e", () => {
    expect(fuelPerUnit(bg("heat.natural_gas"), "m3").kgCo2e.toString()).toBe("1.9645838218");
  });

  it("wood counts CH4 and N2O but keeps its CO2 out of Scope 1", () => {
    const f = fuelPerUnit(bg("heat.wood"), "kg");
    expect(f.biogenicCo2Kg.toString()).toBe("1.7472");
    // 15.6e-6 TJ x (300 x 27.0 + 4 x 273) = 15.6e-6 x 9192
    expect(f.kgCo2e.toString()).toBe("0.1433952");
  });

  it("refuses units it has no data for", () => {
    expect(() => fuelPerUnit(bg("fuel.lpg_vehicle"), "l")).toThrow(UnsupportedUnitError);
    expect(() => fuelPerUnit(bg("heat.natural_gas"), "kg")).toThrow(UnsupportedUnitError);
  });
});

describe("derived per-unit factors (hand-calculated)", () => {
  it("diesel per kg, AR6: 3.1863 CO2 + CH4 + N2O = 3.23707956 kg CO2e", () => {
    const f = fuelPerUnit(fuel("fuel.diesel"), "kg");
    expect(f.co2Kg?.toString()).toBe("3.1863");
    expect(f.kgCo2e.toString()).toBe("3.23707956");
    expect(f.measures).toBe("co2e");
    expect(f.missingGases).toEqual([]);
  });

  it("diesel per kWh (net), AR6 = 0.271011312 kg CO2e", () => {
    expect(fuelPerUnit(fuel("fuel.diesel"), "kWh_ncv").kgCo2e.toString()).toBe("0.271011312");
  });

  it("diesel per GJ, AR5 = 75.2505 kg CO2e", () => {
    expect(fuelPerUnit(fuel("fuel.diesel"), "GJ_ncv", "AR5").kgCo2e.toString()).toBe("75.2505");
  });

  it("tonnes are 1000 kg", () => {
    const kg = fuelPerUnit(fuel("fuel.petrol"), "kg").kgCo2e;
    expect(fuelPerUnit(fuel("fuel.petrol"), "t").kgCo2e.equals(kg.times(1000))).toBe(true);
  });

  it("natural gas heating says plainly that only CO2 is counted", () => {
    const f = fuelPerUnit(fuel("heat.natural_gas"), "kWh_ncv");
    expect(f.kgCo2e.toString()).toBe("0.20196");
    expect(f.missingGases).toEqual(["CH4", "N2O"]);
    expect(f.measures).toBe("co2");
  });

  it("wood CO2 is biogenic and stays out of the scope total", () => {
    const f = fuelPerUnit(fuel("heat.wood"), "kg");
    expect(f.kgCo2e.isZero()).toBe(true);
    expect(f.biogenicCo2Kg.toString()).toBe("1.7472");
  });

  it("electricity per kWh and MWh", () => {
    expect(
      electricityPerUnit(electricity("electricity.grid.location"), "kWh").kgCo2e.toString(),
    ).toBe("0.301");
    expect(
      electricityPerUnit(electricity("electricity.grid.location"), "MWh").kgCo2e.toString(),
    ).toBe("301");
    const market = electricityPerUnit(electricity("electricity.residual_mix"), "kWh");
    expect(market.kgCo2e.toString()).toBe("0.37181");
    expect(market.measures).toBe("co2");
  });

  it("scales linearly with quantity", () => {
    const perKwh = electricityPerUnit(electricity("electricity.grid.location"), "kWh").kgCo2e;
    expect(perKwh.times("12345.6").toString()).toBe("3716.0256");
  });
});

describe("lookup cascade", () => {
  it("uses the Bulgarian grid factor of the activity year", () => {
    const r2024 = findFactor({ key: "electricity.grid.location", region: "BG", year: 2024 });
    expect(r2024.found && r2024.step).toBe("country");
    expect(r2024.found && r2024.set.meta.id).toBe("eea-grid-2024-v1");
    const r2025 = findFactor({ key: "electricity.grid.location", region: "BG", year: 2025 });
    expect(r2025.found && r2025.set.meta.id).toBe("eea-grid-2025-v1");
    expect(r2025.found && r2025.factor.kind === "electricity" && r2025.factor.gramsPerKwh).toBe(
      "195",
    );
    // A later activity year uses the newest set until a newer one is added.
    const r2026 = findFactor({ key: "electricity.grid.location", region: "BG", year: 2026 });
    expect(r2026.found && r2026.set.meta.id).toBe("eea-grid-2025-v1");
  });

  it("uses the nearest set when no set is old enough", () => {
    const r = findFactor({ key: "electricity.grid.location", region: "BG", year: 2020 });
    expect(r.found && r.set.meta.year).toBe(2024);
  });

  it("uses Bulgarian fuel factors first", () => {
    const r = findFactor({ key: "fuel.diesel", region: "BG", year: 2025, unit: "l" });
    expect(r.found && r.step).toBe("country");
    expect(r.found && r.set.meta.id).toBe("bg-nid-2026-v1");
  });

  it("falls back to the EU default when the Bulgarian factor cannot convert the unit", () => {
    const r = findFactor({ key: "heat.natural_gas", region: "BG", year: 2025, unit: "kg" });
    expect(r.found && r.step).toBe("eu_default");
    expect(r.found && r.set.meta.id).toBe("ipcc-2006-fuels-v1");
  });

  it("reports unfactored when no factor can convert the unit", () => {
    const r = findFactor({ key: "fuel.lpg_vehicle", region: "BG", year: 2025, unit: "l" });
    expect(r).toMatchObject({ found: false, reason: "unfactored", unit: "l" });
  });

  it("reports unfactored when nothing matches", () => {
    expect(findFactor({ key: "travel.hotel", region: "BG", year: 2025 })).toEqual({
      found: false,
      reason: "unfactored",
      key: "travel.hotel",
      region: "BG",
      year: 2025,
    });
  });

  it("only searches the sets pinned to a run", () => {
    const r = findFactor({
      key: "electricity.grid.location",
      region: "BG",
      year: 2025,
      setIds: ["ipcc-2006-fuels-v1"],
    });
    expect(r.found).toBe(false);
    expect(() =>
      findFactor({ key: "fuel.diesel", region: "BG", year: 2025, setIds: ["nope"] }),
    ).toThrow(/Unknown factor set/);
  });

  it("gives the citation behind each factor", () => {
    const r = findFactor({
      key: "fuel.diesel",
      region: "EU27",
      year: 2025,
      setIds: ["ipcc-2006-fuels-v1"],
    });
    if (!r.found) throw new Error("expected a factor");
    const cites = citationsFor(r.factor, r.set);
    expect(cites.map((c) => c.location)).toEqual([
      "Table 1.2, Default net calorific values (NCVs), TJ/Gg",
      "Table 3.2.1, Road transport default CO2 emission factors, kg/TJ",
      "Table 3.2.2, Road transport N2O and CH4 default emission factors, kg/TJ",
    ]);
  });
});

describe("factor set integrity", () => {
  it("every factor cites a source that exists in its set", () => {
    for (const set of FACTOR_SETS)
      for (const f of set.factors) expect(() => citationsFor(f, set)).not.toThrow();
  });

  it("every value is a positive decimal string", () => {
    for (const set of FACTOR_SETS)
      for (const f of set.factors) {
        const values =
          f.kind === "fuel"
            ? [
                f.ncvTjPerGg,
                f.ncvMjPerLitre ?? null,
                f.ncvMjPerM3 ?? null,
                f.ncvShareOfGcv ?? null,
                f.co2KgPerTj,
                f.ch4KgPerTj,
                f.n2oKgPerTj,
              ]
            : f.kind === "electricity"
              ? [f.gramsPerKwh]
              : [f.kgCo2ePerEur];
        for (const v of values) if (v !== null) expect(new Decimal(v).isPositive()).toBe(true);
      }
  });

  it("has one factor per key and region within a set", () => {
    for (const set of FACTOR_SETS) {
      const seen = set.factors.map((f) => `${f.key}|${f.region}`);
      expect(new Set(seen).size).toBe(seen.length);
    }
  });

  it("published sets are frozen in memory", () => {
    const set = FACTOR_SETS[0] as FactorSet;
    expect(Object.isFrozen(set.factors[0])).toBe(true);
  });
});

describe("immutability lock", () => {
  it("matches sets.lock.json", () => {
    expect(checkLock(readLock())).toEqual([]);
  });

  it("catches an edited published set", () => {
    const edited = FACTOR_SETS.map((s) =>
      s.meta.id === "eea-grid-2024-v1"
        ? {
            ...s,
            factors: s.factors.map((f) =>
              f.kind === "electricity" && f.region === "BG" ? { ...f, gramsPerKwh: "300" } : f,
            ),
          }
        : s,
    );
    expect(checkLock(readLock(), edited)).toEqual([
      "eea-grid-2024-v1 changed after it was published. Published sets are immutable: add a new version instead.",
    ]);
  });

  it("catches a deleted set and an unlocked new set, and ignores drafts", () => {
    const draft: FactorSet = {
      meta: { ...(FACTOR_SETS[1] as FactorSet).meta, id: "draft-x", status: "draft" },
      factors: [],
    };
    const withoutAib = FACTOR_SETS.filter((s) => s.meta.id !== "aib-residual-mix-2025-v1");
    const issues = checkLock(readLock(), [...withoutAib, draft]);
    expect(issues).toEqual([
      "aib-residual-mix-2025-v1 is locked but no longer exists. Sets are never deleted: mark it retired.",
    ]);
    const unlocked = { ...draft, meta: { ...draft.meta, status: "published" as const } };
    expect(checkLock(readLock(), [...FACTOR_SETS, unlocked])).toEqual([
      "draft-x is published but not locked. Run pnpm factors:lock.",
    ]);
    expect(fingerprint({ b: 1, a: 2 })).toBe(fingerprint({ a: 2, b: 1 }));
  });
});
