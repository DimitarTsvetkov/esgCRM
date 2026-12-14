// Calculation engine v1.
//   Scope 1 and 2: activity-based from quantities (litres, kWh, m3...), tier 2.
//   Scope 3: spend-based from categorised payments (EEIO factors, euros brought to the factor's
//   price year with the HICP, VAT taken out for VAT-registered companies), tier 4.
// Pure and deterministic: no I/O, no clock, no randomness (emissions-calculation skill).
import {
  BG_VAT_TABLE_ID,
  DEFAULT_GWP,
  electricityPerUnit,
  findFactor,
  fuelPerUnit,
  getActivityType,
  getCategory,
  HICP_2026_02,
  spendFactorKey,
  toPriceYear,
  withoutVat,
  type ElectricityUnit,
  type Factor,
  type FactorSet,
  type FuelUnit,
  type GwpBasis,
  type MatchStep,
  type Region,
} from "@esg/factors";
import Decimal from "decimal.js";

export const ENGINE_VERSION = "calc-v1";

export interface ActivityInput {
  /** Stable id of the activity record (sourceId on every line). */
  id: string;
  /** Activity type (the factor key), for example "fuel.diesel", "heat.wood", "electricity.grid". */
  category: string;
  quantity: string;
  unit: string;
  /** ISO dates. The factor year is the year of periodFrom. */
  periodFrom: string;
  periodTo: string;
  /** The payment this quantity belongs to. That payment then gives no spend line. */
  transactionId?: string;
}

export interface TransactionInput {
  id: string;
  /** The current ESG category, or null while it has none. */
  category: string | null;
  /** Amount in euros as booked (VAT included), or null when no exchange rate is known yet. */
  amountEur: string | null;
  /** ISO date. */
  bookedAt: string;
  direction: "in" | "out";
  excluded: boolean;
}

export interface RunInput {
  region: Region;
  activities: ReadonlyArray<ActivityInput>;
  transactions?: ReadonlyArray<TransactionInput>;
  /** A VAT-registered company gets the VAT back, so its spending is counted without VAT. */
  vatRegistered?: boolean;
  gwpBasis?: GwpBasis;
  /** Factor sets pinned to this run; all published sets when left out. */
  setIds?: ReadonlyArray<string>;
}

export type Scope2Method = "location" | "market";

interface LineBase {
  sourceId: string;
  categoryCode: string;
  factorId: string;
  factorSetId: string;
  factorSetVersion: number;
  matchStep: MatchStep;
  /** co2e when all greenhouse gases are counted; co2 when the factor gives carbon dioxide only. */
  measures: "co2e" | "co2";
  kgCo2e: Decimal;
  biogenicCo2Kg: Decimal;
  /** First day of the month the line belongs to (ISO date), for monthly charts. */
  bookedMonth: string;
}

export interface ActivityLine extends LineBase {
  sourceType: "activity";
  scope: 1 | 2;
  scope2Method?: Scope2Method;
  method: "activity";
  qualityTier: 2;
  quantity: string;
  unit: string;
}

export interface SpendLine extends LineBase {
  sourceType: "transaction";
  scope: 3;
  s3Category: number;
  method: "spend";
  qualityTier: 4;
  /** The payment in euros as booked. */
  spendEur: Decimal;
  /** VAT rate taken out (percent), or null when none was. */
  vatRate: string | null;
  /** The amount the factor was applied to: without VAT if recoverable, at the factor's prices. */
  spendEurFactorBasis: Decimal;
  priceYear: number;
  /** True when the payment is newer than the latest published price index. */
  usedLatestIndex: boolean;
}

export type EmissionLine = ActivityLine | SpendLine;

export type UnfactoredReason =
  /** No factor for this category, region and unit. */
  | "unfactored"
  /** The category is not one the engine knows. */
  | "unknown_category"
  /** A payment without an ESG category yet (or "unknown"). */
  | "uncategorised"
  /** Fuel, energy or refrigerant paid for: the amount bought (litres, kWh, kg) is needed. */
  | "needs_quantity"
  /** A payment in a currency without a known euro amount yet. */
  | "no_eur_amount";

export interface UnfactoredItem {
  sourceType: "activity" | "transaction";
  sourceId: string;
  categoryCode: string | null;
  quantity?: string;
  unit?: string;
  spendEur?: Decimal;
  bookedMonth: string;
  reason: UnfactoredReason;
}

export interface RunResult {
  lines: EmissionLine[];
  unfactored: UnfactoredItem[];
  totals: {
    scope1Kg: Decimal;
    scope2LocationKg: Decimal;
    scope2MarketKg: Decimal;
    scope3Kg: Decimal;
    /** Scope 1 + Scope 2 location-based. */
    totalLocationKg: Decimal;
    /** Scope 1 + Scope 2 location-based + Scope 3 (market-based Scope 2 is never added). */
    totalKg: Decimal;
    biogenicCo2Kg: Decimal;
  };
  /** Every factor set, price index and VAT table the run used, for the run record. */
  factorSets: Array<{ id: string; version: number }>;
}

const ELECTRICITY_KEYS: Readonly<
  Record<Scope2Method, "electricity.grid.location" | "electricity.residual_mix">
> = {
  location: "electricity.grid.location",
  market: "electricity.residual_mix",
};

function yearOf(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isInteger(year)) throw new Error(`Bad date: ${isoDate}`);
  return year;
}

function monthOf(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(isoDate)) throw new Error(`Bad date: ${isoDate}`);
  return `${isoDate.slice(0, 7)}-01`;
}

function factorId(set: FactorSet, factor: Factor): string {
  return `${set.meta.id}:${factor.key}:${factor.region}`;
}

export function calculateRun(input: RunInput): RunResult {
  const gwp = input.gwpBasis ?? DEFAULT_GWP;
  const lines: EmissionLine[] = [];
  const unfactored: UnfactoredItem[] = [];
  const setsUsed = new Map<string, number>();
  const pinned = input.setIds ? { setIds: input.setIds } : {};

  // ---- Activities (Scope 1 and 2) ----
  for (const a of input.activities) {
    const quantity = new Decimal(a.quantity);
    const bookedMonth = monthOf(a.periodFrom);
    // Lines carry the ESG category (heat.wood counts under heat.other_fuels, for example).
    const categoryCode = getActivityType(a.category)?.categoryCode ?? a.category;
    const base = {
      sourceType: "activity" as const,
      sourceId: a.id,
      categoryCode,
      method: "activity" as const,
      qualityTier: 2 as const,
      quantity: a.quantity,
      unit: a.unit,
      bookedMonth,
    };
    const lookup = (key: string) =>
      findFactor({
        key,
        region: input.region,
        year: yearOf(a.periodFrom),
        unit: a.unit,
        ...pinned,
      });
    const miss = (reason: UnfactoredReason) =>
      unfactored.push({
        sourceType: "activity",
        sourceId: a.id,
        categoryCode,
        quantity: a.quantity,
        unit: a.unit,
        bookedMonth,
        reason,
      });

    if (a.category === "electricity.grid") {
      for (const method of ["location", "market"] as const) {
        const r = lookup(ELECTRICITY_KEYS[method]);
        if (!r.found || r.factor.kind !== "electricity") {
          miss("unfactored");
          continue;
        }
        const per = electricityPerUnit(r.factor, a.unit as ElectricityUnit, gwp);
        setsUsed.set(r.set.meta.id, r.set.meta.version);
        lines.push({
          ...base,
          scope: 2,
          scope2Method: method,
          factorId: factorId(r.set, r.factor),
          factorSetId: r.set.meta.id,
          factorSetVersion: r.set.meta.version,
          matchStep: r.step,
          measures: per.measures,
          kgCo2e: per.kgCo2e.times(quantity),
          biogenicCo2Kg: new Decimal(0),
        });
      }
      continue;
    }

    if (!a.category.startsWith("fuel.") && !a.category.startsWith("heat.")) {
      miss("unknown_category");
      continue;
    }
    const r = lookup(a.category);
    if (!r.found || r.factor.kind !== "fuel") {
      miss("unfactored");
      continue;
    }
    const per = fuelPerUnit(r.factor, a.unit as FuelUnit, gwp);
    setsUsed.set(r.set.meta.id, r.set.meta.version);
    lines.push({
      ...base,
      scope: 1,
      factorId: factorId(r.set, r.factor),
      factorSetId: r.set.meta.id,
      factorSetVersion: r.set.meta.version,
      matchStep: r.step,
      measures: per.measures,
      kgCo2e: per.kgCo2e.times(quantity),
      biogenicCo2Kg: per.biogenicCo2Kg.times(quantity),
    });
  }

  // ---- Payments (Scope 3 spend-based) ----
  // A payment with a linked quantity is counted once, from the quantity (rule 9).
  const covered = new Set(
    input.activities.flatMap((a) => (a.transactionId ? [a.transactionId] : [])),
  );
  let usedVat = false;
  let usedIndex = false;
  for (const t of input.transactions ?? []) {
    if (t.direction !== "out" || t.excluded || covered.has(t.id)) continue;
    const bookedMonth = monthOf(t.bookedAt);
    const category = getCategory(t.category);
    if (category?.excluded) continue;
    const miss = (reason: UnfactoredReason) =>
      unfactored.push({
        sourceType: "transaction",
        sourceId: t.id,
        categoryCode: t.category,
        ...(t.amountEur === null ? {} : { spendEur: new Decimal(t.amountEur) }),
        bookedMonth,
        reason,
      });
    if (!category || category.code === "unknown") {
      miss("uncategorised");
      continue;
    }
    if (category.scope === 1 || category.scope === 2) {
      // Spending on fuel or energy says little about the amount burnt; ask for the quantity.
      miss("needs_quantity");
      continue;
    }
    if (t.amountEur === null) {
      miss("no_eur_amount");
      continue;
    }
    const key = spendFactorKey(category.code);
    const year = yearOf(t.bookedAt);
    const r = key
      ? findFactor({ key, region: input.region, year, unit: "EUR", ...pinned })
      : undefined;
    if (!r?.found || r.factor.kind !== "spend") {
      miss("unfactored");
      continue;
    }
    const spendEur = new Decimal(t.amountEur);
    const net = input.vatRegistered
      ? withoutVat(spendEur, category.code)
      : { amountEur: spendEur, vatRate: null };
    if (net.vatRate !== null) usedVat = true;
    const priced = toPriceYear(net.amountEur, year, r.factor.priceYear, r.factor.region);
    usedIndex = true;
    setsUsed.set(r.set.meta.id, r.set.meta.version);
    lines.push({
      sourceType: "transaction",
      sourceId: t.id,
      categoryCode: category.code,
      scope: 3,
      s3Category: category.s3Category ?? 1,
      method: "spend",
      qualityTier: 4,
      spendEur,
      vatRate: net.vatRate,
      spendEurFactorBasis: priced.amountEur,
      priceYear: r.factor.priceYear,
      usedLatestIndex: priced.usedLatestIndex,
      factorId: factorId(r.set, r.factor),
      factorSetId: r.set.meta.id,
      factorSetVersion: r.set.meta.version,
      matchStep: r.step,
      measures: "co2e",
      kgCo2e: priced.amountEur.times(r.factor.kgCo2ePerEur),
      biogenicCo2Kg: new Decimal(0),
      bookedMonth,
    });
  }
  if (usedIndex) setsUsed.set(HICP_2026_02.id, 1);
  if (usedVat) setsUsed.set(BG_VAT_TABLE_ID, 1);

  const sum = (
    pick: (l: EmissionLine) => boolean,
    value: (l: EmissionLine) => Decimal = (l) => l.kgCo2e,
  ) => lines.filter(pick).reduce((acc, l) => acc.plus(value(l)), new Decimal(0));
  const scope1Kg = sum((l) => l.scope === 1);
  const scope2LocationKg = sum((l) => l.scope === 2 && l.scope2Method === "location");
  const scope2MarketKg = sum((l) => l.scope === 2 && l.scope2Method === "market");
  const scope3Kg = sum((l) => l.scope === 3);

  return {
    lines,
    unfactored,
    totals: {
      scope1Kg,
      scope2LocationKg,
      scope2MarketKg,
      scope3Kg,
      totalLocationKg: scope1Kg.plus(scope2LocationKg),
      totalKg: scope1Kg.plus(scope2LocationKg).plus(scope3Kg),
      biogenicCo2Kg: sum(
        () => true,
        (l) => l.biogenicCo2Kg,
      ),
    },
    factorSets: [...setsUsed]
      .map(([id, version]) => ({ id, version }))
      .sort((x, y) => (x.id < y.id ? -1 : 1)),
  };
}
