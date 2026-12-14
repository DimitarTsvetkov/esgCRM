// Energy content of measured quantities, for the energy figure in the report (VS B3, para 32).
// Fuels use the net calorific value of the same factor the emissions come from; electricity is
// taken as metered. Biomass counts as renewable; fossil fuels and grid electricity as
// non-renewable (a supplier's renewable share is entered by the company, not assumed).
import Decimal from "decimal.js";
import { fuelEnergyTjPerUnit } from "./derive";
import { getActivityType } from "./activity-types";
import { findFactor } from "./lookup";
import type { Region } from "./types";

const MWH_PER_TJ = new Decimal(1_000_000).dividedBy(3600); // 1 MWh = 3.6 GJ

export interface EnergyAmount {
  kind: "electricity" | "fuels";
  mwh: Decimal;
  renewable: boolean;
}

/** MWh in a measured quantity, or null when it cannot be converted (no energy content known). */
export function energyOf(
  activityKey: string,
  quantity: Decimal.Value,
  unit: string,
  year: number,
  region: Region = "BG",
): EnergyAmount | null {
  const type = getActivityType(activityKey);
  if (!type) return null;
  const q = new Decimal(quantity);
  if (type.group === "electricity") {
    if (unit === "kWh") return { kind: "electricity", mwh: q.dividedBy(1000), renewable: false };
    if (unit === "MWh") return { kind: "electricity", mwh: q, renewable: false };
    return null;
  }
  const found = findFactor({ key: activityKey, region, year, unit });
  if (!found.found || found.factor.kind !== "fuel") return null;
  const tj = fuelEnergyTjPerUnit(found.factor, unit);
  if (tj === null) return null;
  return {
    kind: "fuels",
    mwh: q.times(tj).times(MWH_PER_TJ),
    renewable: found.factor.carbon !== "fossil",
  };
}
