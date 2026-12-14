// What a company can enter as a measured quantity (step 1.5), and which ESG category each one
// counts under. The key is the factor key the calculation looks up; the units offered are the
// ones a published factor can convert (see activityUnits()).
import { findFactor } from "./lookup";
import type { Region } from "./types";

export type ActivityGroup = "vehicles" | "heating" | "electricity";

export interface ActivityType {
  key: string;
  categoryCode: string;
  group: ActivityGroup;
  nameEn: string;
  nameBg: string;
  /** Units people buy it in, most common first. Only those a factor can convert are offered. */
  units: readonly string[];
}

const UNITS: Readonly<Record<string, readonly string[]>> = {
  "fuel.diesel": ["l", "kg"],
  "fuel.petrol": ["l", "kg"],
  "electricity.grid": ["kWh", "MWh"],
  "heat.natural_gas": ["m3", "kWh_gcv", "MWh_gcv"],
  "heat.gas_oil": ["l", "kg", "t"],
};

const a = (
  key: string,
  categoryCode: string,
  group: ActivityGroup,
  nameEn: string,
  nameBg: string,
): ActivityType => ({
  key,
  categoryCode,
  group,
  nameEn,
  nameBg,
  units: UNITS[key] ?? (group === "vehicles" ? ["l", "kg"] : ["kg", "t"]),
});

export const ACTIVITY_TYPES: readonly ActivityType[] = [
  a("fuel.diesel", "fuel.diesel", "vehicles", "Diesel", "Дизелово гориво"),
  a("fuel.petrol", "fuel.petrol", "vehicles", "Petrol", "Бензин"),
  a("fuel.lpg_vehicle", "fuel.lpg_vehicle", "vehicles", "LPG (autogas)", "Автогаз (пропан-бутан)"),
  a("fuel.cng_vehicle", "fuel.cng_vehicle", "vehicles", "CNG (methane)", "Метан (CNG)"),
  a("electricity.grid", "electricity.grid", "electricity", "Electricity", "Електроенергия"),
  a("heat.natural_gas", "heat.natural_gas", "heating", "Natural gas", "Природен газ"),
  a("heat.gas_oil", "heat.other_fuels", "heating", "Heating oil (gas oil)", "Нафта за отопление"),
  a("heat.lpg", "heat.other_fuels", "heating", "LPG (heating)", "Пропан-бутан за отопление"),
  a("heat.kerosene", "heat.other_fuels", "heating", "Kerosene", "Керосин"),
  a("heat.residual_fuel_oil", "heat.other_fuels", "heating", "Fuel oil (mazut)", "Мазут"),
  a("heat.lignite", "heat.other_fuels", "heating", "Lignite", "Лигнитни въглища"),
  a("heat.bituminous_coal", "heat.other_fuels", "heating", "Bituminous coal", "Черни въглища"),
  a("heat.anthracite", "heat.other_fuels", "heating", "Anthracite", "Антрацит"),
  a(
    "heat.brown_coal_briquettes",
    "heat.other_fuels",
    "heating",
    "Brown coal briquettes",
    "Брикети от кафяви въглища",
  ),
  a("heat.coke", "heat.other_fuels", "heating", "Coke", "Кокс"),
  a("heat.wood", "heat.other_fuels", "heating", "Wood and pellets", "Дърва и пелети"),
];

const BY_KEY = new Map(ACTIVITY_TYPES.map((t) => [t.key, t]));

export function getActivityType(key: string): ActivityType | undefined {
  return BY_KEY.get(key);
}

/** The units offered for a type: the usual ones that a published factor can convert. */
export function activityUnits(key: string, year: number, region: Region = "BG"): string[] {
  const type = BY_KEY.get(key);
  if (!type) return [];
  const lookupKey = key === "electricity.grid" ? "electricity.grid.location" : key;
  return type.units.filter((unit) => findFactor({ key: lookupKey, region, year, unit }).found);
}
