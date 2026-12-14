// Pure dashboard maths: turns the lines of one calculation run into chart data.
// Kept apart from the loader so it can be tested without a database.
import { Decimal } from "@esg/calc";

export interface DashboardLine {
  category_code: string | null;
  scope: number | null;
  method: string | null;
  scope2_method: string | null;
  spend_eur: string | null;
  kg_co2e: string | null;
  unfactored_reason: string | null;
  booked_month: string;
  quantity?: string | null;
  unit?: string | null;
}

export interface MonthTotals {
  /** 1 to 12 */
  month: number;
  s1: number;
  s2: number;
  s3: number;
}

export interface CategoryTotal {
  /** null for the "Other" bar. */
  code: string | null;
  scope: 1 | 2 | 3 | null;
  kg: number;
  /** How many categories "Other" holds (1 for a single category). */
  count: number;
}

export interface Summary {
  months: MonthTotals[];
  categories: CategoryTotal[];
  completeness: {
    counted: number;
    notCounted: number;
    /** Euros of payments that are not counted yet. */
    notCountedEur: number;
    /** Euros of payments that are counted. */
    countedEur: number;
  };
  quality: { activityKg: number; spendKg: number };
  /** Electricity bought, from measured quantities (kWh); null when none were entered. */
  electricityKwh: number | null;
}

export const TOP_CATEGORIES = 9;

function asScope(n: number | null): 1 | 2 | 3 | null {
  return n === 1 || n === 2 || n === 3 ? n : null;
}

/**
 * Sums the lines of one run. Market-based Scope 2 lines are left out everywhere: the
 * headline total is location-based and the market-based figure is shown apart.
 */
export function summariseLines(lines: DashboardLine[]): Summary {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    s1: new Decimal(0),
    s2: new Decimal(0),
    s3: new Decimal(0),
  }));
  const byCategory = new Map<string, { scope: 1 | 2 | 3 | null; kg: Decimal }>();
  let counted = 0;
  let notCounted = 0;
  let notCountedEur = new Decimal(0);
  let countedEur = new Decimal(0);
  let activityKg = new Decimal(0);
  let spendKg = new Decimal(0);
  let electricityKwh: Decimal | null = null;

  for (const l of lines) {
    if (l.unfactored_reason) {
      notCounted += 1;
      if (l.spend_eur) notCountedEur = notCountedEur.plus(l.spend_eur);
      continue;
    }
    if (l.scope2_method === "market") continue;
    counted += 1;
    if (l.spend_eur) countedEur = countedEur.plus(l.spend_eur);
    const kg = new Decimal(l.kg_co2e ?? 0);
    const scope = asScope(l.scope);
    const month = Number(l.booked_month.slice(5, 7));
    const m = months[month - 1];
    if (m && scope) m[`s${scope}`] = m[`s${scope}`].plus(kg);
    const code = l.category_code ?? "unknown";
    const c = byCategory.get(code) ?? { scope, kg: new Decimal(0) };
    c.kg = c.kg.plus(kg);
    byCategory.set(code, c);
    if (
      l.category_code === "electricity.grid" &&
      l.quantity &&
      (l.unit === "kWh" || l.unit === "MWh")
    ) {
      const kwh = new Decimal(l.quantity).times(l.unit === "MWh" ? 1000 : 1);
      electricityKwh = (electricityKwh ?? new Decimal(0)).plus(kwh);
    }
    if (l.method === "spend") spendKg = spendKg.plus(kg);
    else activityKg = activityKg.plus(kg);
  }

  const sorted = [...byCategory.entries()]
    .filter(([, c]) => c.kg.gt(0))
    .sort(([ca, a], [cb, b]) => b.kg.comparedTo(a.kg) || ca.localeCompare(cb));
  // Top 9 by name, the rest folded into one "Other" bar (never a 10th colour).
  const fits = sorted.length <= TOP_CATEGORIES + 1;
  const head = fits ? sorted : sorted.slice(0, TOP_CATEGORIES);
  const tail = fits ? [] : sorted.slice(TOP_CATEGORIES);
  const categories: CategoryTotal[] = head.map(([code, c]) => ({
    code,
    scope: c.scope,
    kg: c.kg.toNumber(),
    count: 1,
  }));
  if (tail.length > 0) {
    categories.push({
      code: null,
      scope: null,
      kg: tail.reduce((a, [, c]) => a.plus(c.kg), new Decimal(0)).toNumber(),
      count: tail.length,
    });
  }

  return {
    months: months.map((m) => ({
      month: m.month,
      s1: m.s1.toNumber(),
      s2: m.s2.toNumber(),
      s3: m.s3.toNumber(),
    })),
    categories,
    completeness: {
      counted,
      notCounted,
      notCountedEur: notCountedEur.toNumber(),
      countedEur: countedEur.toNumber(),
    },
    quality: { activityKg: activityKg.toNumber(), spendKg: spendKg.toNumber() },
    electricityKwh: electricityKwh ? electricityKwh.toNumber() : null,
  };
}

/** Relative change; null when there is nothing to compare with. Lower is better. */
export function relativeChange(
  current: number,
  previous: number | null | undefined,
): number | null {
  if (previous === null || previous === undefined || previous <= 0) return null;
  return (current - previous) / previous;
}
