// Turns factors as printed in a source into per-unit factors. Pure, decimal-only.
import Decimal from "decimal.js";
import { DEFAULT_GWP, GWP100 } from "./gwp";
import type { ElectricityFactor, Factor, FuelFactor, GwpBasis } from "./types";

/** Units a fuel factor can be expressed in, when the factor has the data for it. */
export const FUEL_UNITS = [
  "kg",
  "t",
  "l",
  "m3",
  "GJ_ncv",
  "kWh_ncv",
  "MWh_ncv",
  "kWh_gcv",
  "MWh_gcv",
] as const;
export type FuelUnit = (typeof FUEL_UNITS)[number];
export const ELECTRICITY_UNITS = ["kWh", "MWh"] as const;
export type ElectricityUnit = (typeof ELECTRICITY_UNITS)[number];

/** Thrown when a factor lacks the data to convert a unit (for example litres without MJ/l). */
export class UnsupportedUnitError extends Error {
  constructor(
    readonly key: string,
    readonly unit: string,
  ) {
    super(`Factor ${key} cannot convert ${unit}`);
    this.name = "UnsupportedUnitError";
  }
}

const MJ_PER_TJ = new Decimal(1_000_000);
const TJ_PER_NET_ENERGY_UNIT: Readonly<Record<"GJ_ncv" | "kWh_ncv" | "MWh_ncv", Decimal>> = {
  GJ_ncv: new Decimal("0.001"),
  kWh_ncv: new Decimal("0.0000036"), // 1 kWh = 3.6 MJ
  MWh_ncv: new Decimal("0.0036"),
};
const KG_PER_MASS_UNIT: Readonly<Record<"kg" | "t", Decimal>> = {
  kg: new Decimal(1),
  t: new Decimal(1000),
};

/** TJ (net) in one unit, or null when the factor has no data for that unit. */
function tjPerUnitOrNull(factor: FuelFactor, unit: FuelUnit): Decimal | null {
  switch (unit) {
    case "kg":
    case "t":
      // NCV in TJ/Gg: 1 Gg = 1,000,000 kg.
      return factor.ncvTjPerGg === null
        ? null
        : new Decimal(factor.ncvTjPerGg).times(KG_PER_MASS_UNIT[unit]).dividedBy(1_000_000);
    case "l":
      return factor.ncvMjPerLitre ? new Decimal(factor.ncvMjPerLitre).dividedBy(MJ_PER_TJ) : null;
    case "m3":
      return factor.ncvMjPerM3 ? new Decimal(factor.ncvMjPerM3).dividedBy(MJ_PER_TJ) : null;
    case "kWh_gcv":
    case "MWh_gcv":
      return factor.ncvShareOfGcv
        ? TJ_PER_NET_ENERGY_UNIT[unit === "kWh_gcv" ? "kWh_ncv" : "MWh_ncv"].times(
            factor.ncvShareOfGcv,
          )
        : null;
    default:
      return TJ_PER_NET_ENERGY_UNIT[unit];
  }
}

export function supportsUnit(factor: Factor, unit: string): boolean {
  if (factor.kind === "electricity") return (ELECTRICITY_UNITS as readonly string[]).includes(unit);
  if (factor.kind === "spend") return unit === "EUR";
  return (
    (FUEL_UNITS as readonly string[]).includes(unit) &&
    tjPerUnitOrNull(factor, unit as FuelUnit) !== null
  );
}

export type Gas = "CO2" | "CH4" | "N2O";

export interface PerUnitFactor {
  unit: FuelUnit | ElectricityUnit;
  /** kg of each gas per unit. null when the source does not give that gas. */
  co2Kg: Decimal | null;
  ch4Kg: Decimal | null;
  n2oKg: Decimal | null;
  /** Fossil kg CO2e per unit, the figure that counts towards Scope 1 or 2. */
  kgCo2e: Decimal;
  /** Biogenic CO2 per unit, reported apart from the scopes (zero for fossil fuels). */
  biogenicCo2Kg: Decimal;
  /** Gases the factor leaves out, so the UI and report can say so. */
  missingGases: ReadonlyArray<Gas>;
  /** What kgCo2e counts: all three gases weighted by GWP, or carbon dioxide only. */
  measures: "co2e" | "co2";
  gwpBasis: GwpBasis;
}

/** Net energy (TJ) in one unit of the fuel, or null when the factor cannot convert the unit. */
export function fuelEnergyTjPerUnit(factor: FuelFactor, unit: string): Decimal | null {
  if (!(FUEL_UNITS as readonly string[]).includes(unit)) return null;
  return tjPerUnitOrNull(factor, unit as FuelUnit);
}

function tjPerUnit(factor: FuelFactor, unit: FuelUnit): Decimal {
  const tj = tjPerUnitOrNull(factor, unit);
  if (tj === null) throw new UnsupportedUnitError(factor.key, unit);
  return tj;
}

export function fuelPerUnit(
  factor: FuelFactor,
  unit: FuelUnit,
  gwpBasis: GwpBasis = DEFAULT_GWP,
): PerUnitFactor {
  const tj = tjPerUnit(factor, unit);
  const gwp = GWP100[gwpBasis];
  const co2 = new Decimal(factor.co2KgPerTj).times(tj);
  const ch4 = factor.ch4KgPerTj === null ? null : new Decimal(factor.ch4KgPerTj).times(tj);
  const n2o = factor.n2oKgPerTj === null ? null : new Decimal(factor.n2oKgPerTj).times(tj);
  const ch4Gwp = factor.carbon === "fossil" ? gwp.ch4Fossil : gwp.ch4NonFossil;

  let kgCo2e = new Decimal(0);
  if (factor.carbon === "fossil") kgCo2e = kgCo2e.plus(co2);
  if (ch4) kgCo2e = kgCo2e.plus(ch4.times(ch4Gwp));
  if (n2o) kgCo2e = kgCo2e.plus(n2o.times(gwp.n2o));

  const missingGases: Gas[] = [];
  if (ch4 === null) missingGases.push("CH4");
  if (n2o === null) missingGases.push("N2O");

  return {
    unit,
    co2Kg: co2,
    ch4Kg: ch4,
    n2oKg: n2o,
    kgCo2e,
    biogenicCo2Kg: factor.carbon === "biogenic" ? co2 : new Decimal(0),
    missingGases,
    measures: missingGases.length === 0 ? "co2e" : "co2",
    gwpBasis,
  };
}

export function electricityPerUnit(
  factor: ElectricityFactor,
  unit: ElectricityUnit,
  gwpBasis: GwpBasis = DEFAULT_GWP,
): PerUnitFactor {
  const kgPerKwh = new Decimal(factor.gramsPerKwh).dividedBy(1000);
  const kg = unit === "kWh" ? kgPerKwh : kgPerKwh.times(1000);
  return {
    unit,
    co2Kg: factor.gas === "co2" ? kg : null,
    ch4Kg: null,
    n2oKg: null,
    kgCo2e: kg,
    biogenicCo2Kg: new Decimal(0),
    missingGases: factor.gas === "co2" ? ["CH4", "N2O"] : [],
    measures: factor.gas,
    gwpBasis,
  };
}
