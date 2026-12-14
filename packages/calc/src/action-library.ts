// Action library for the reduction plan (step 2.7).
// The shares below are the app's own rough assumptions, not measured values.
// They give an order of magnitude so a company can rank options; the user can
// always type their own estimate. Expert review is pending (TODO.md [verify]).
import Decimal from "decimal.js";

export type CostBand = "low" | "medium" | "high";

export interface LibraryAction {
  key: string;
  /** GHG Protocol scope the action mainly reduces. */
  scope: 1 | 2 | 3;
  /** Taxonomy category codes whose emissions the action reduces. */
  categories: readonly string[];
  /** Assumed share of those emissions the action removes (0..1). null = no estimate. */
  share: number | null;
  costBand: CostBand;
  /** True when the saving shows in market-based figures only (e.g. a green tariff). */
  marketBasedOnly?: boolean;
}

const VEHICLE_FUELS = [
  "fuel.diesel",
  "fuel.petrol",
  "fuel.lpg_vehicle",
  "fuel.cng_vehicle",
] as const;
const HEAT = ["heat.natural_gas", "heat.other_fuels", "heat.district"] as const;

export const ACTION_LIBRARY: readonly LibraryAction[] = [
  {
    key: "green_tariff",
    scope: 2,
    categories: ["electricity.grid"],
    share: 1,
    costBand: "low",
    marketBasedOnly: true,
  },
  { key: "led_retrofit", scope: 2, categories: ["electricity.grid"], share: 0.1, costBand: "low" },
  { key: "solar_pv", scope: 2, categories: ["electricity.grid"], share: 0.3, costBand: "high" },
  { key: "eco_driving", scope: 1, categories: VEHICLE_FUELS, share: 0.05, costBand: "low" },
  { key: "ev_hybrid", scope: 1, categories: VEHICLE_FUELS, share: 0.3, costBand: "high" },
  { key: "heat_pump", scope: 1, categories: HEAT, share: 0.5, costBand: "high" },
  { key: "rail_freight", scope: 3, categories: ["freight.road"], share: 0.2, costBand: "medium" },
  { key: "fewer_flights", scope: 3, categories: ["travel.air"], share: 0.3, costBand: "low" },
  {
    key: "waste_separation",
    scope: 3,
    categories: ["waste.services"],
    share: 0.2,
    costBand: "low",
  },
  { key: "remote_work", scope: 3, categories: [], share: null, costBand: "low" },
];

export const LIBRARY_KEYS: readonly string[] = ACTION_LIBRARY.map((a) => a.key);

export function libraryAction(key: string): LibraryAction | undefined {
  return ACTION_LIBRARY.find((a) => a.key === key);
}

/** kg CO2e per category code (location-based), e.g. from the latest calculation run. */
export type CategoryKg = Readonly<Record<string, Decimal | string>>;

/**
 * Rough yearly saving in kg CO2e for a library action, given the company's
 * emissions by category. Returns null when the action has no estimate or the
 * company has no emissions in its categories.
 */
export function estimateFor(key: string, byCategory: CategoryKg): Decimal | null {
  const action = libraryAction(key);
  if (!action || action.share === null) return null;
  let base = new Decimal(0);
  for (const code of action.categories) {
    const v = byCategory[code];
    if (v !== undefined) base = base.plus(v);
  }
  if (base.lte(0)) return null;
  return base.times(action.share).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export interface Suggestion {
  action: LibraryAction;
  estimateKg: Decimal | null;
}

/** Library actions ranked by estimated saving (largest first); no-estimate entries last. */
export function suggestActions(
  byCategory: CategoryKg,
  exclude: ReadonlySet<string> = new Set(),
): Suggestion[] {
  return ACTION_LIBRARY.filter((a) => !exclude.has(a.key))
    .map((action) => ({ action, estimateKg: estimateFor(action.key, byCategory) }))
    .filter((s) => s.estimateKg !== null || s.action.share === null)
    .sort((a, b) => {
      if (a.estimateKg === null) return b.estimateKg === null ? 0 : 1;
      if (b.estimateKg === null) return -1;
      return b.estimateKg.comparedTo(a.estimateKg);
    });
}

/**
 * Linear annual reduction commonly used for a 1.5°C-aligned absolute
 * contraction path (about 4.2% of the base year per year). [verify] wording
 * against SBTi before claiming any alignment in the UI.
 */
export const LINEAR_RATE_15C = 0.042;

/** Suggested reduction percent for a target year: 4.2% x years, capped at 90%. */
export function suggestedReductionPct(baseYear: number, targetYear: number): number {
  const years = Math.max(0, targetYear - baseYear);
  return Math.min(90, Math.round(years * LINEAR_RATE_15C * 1000) / 10);
}

export interface PathPoint {
  year: number;
  /** Target kg on a straight line from the base year to the target year. */
  targetKg: Decimal;
}

/** Straight-line target path, one point per year from base to target year inclusive. */
export function targetPath(
  baseYear: number,
  baseKg: Decimal | string,
  targetYear: number,
  reductionPct: number | string,
): PathPoint[] {
  const base = new Decimal(baseKg);
  const end = base.times(new Decimal(100).minus(reductionPct)).div(100);
  const span = targetYear - baseYear;
  if (span <= 0) return [{ year: baseYear, targetKg: base }];
  const points: PathPoint[] = [];
  for (let y = baseYear; y <= targetYear; y++) {
    const f = new Decimal(y - baseYear).div(span);
    points.push({ year: y, targetKg: base.plus(end.minus(base).times(f)).toDecimalPlaces(3) });
  }
  return points;
}

/**
 * Progress towards the target: share of the planned reduction achieved by the
 * actual figure (0..1+, may be negative when emissions grew). null when the
 * planned reduction is zero.
 */
export function targetProgress(
  baseKg: Decimal | string,
  reductionPct: number | string,
  actualKg: Decimal | string,
): Decimal | null {
  const base = new Decimal(baseKg);
  const planned = base.times(reductionPct).div(100);
  if (planned.lte(0)) return null;
  return base.minus(actualKg).div(planned);
}
