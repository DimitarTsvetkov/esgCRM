// Factor lookup: country first, then the EU default, then "unfactored".
// Year rule (emissions-calculation skill, rule 6): the latest set whose year is <= the activity
// year, or the nearest set when none is that old.
import { supportsUnit } from "./derive";
import { getFactorSet, FACTOR_SETS } from "./registry";
import type { Factor, FactorSet, Region } from "./types";

export type MatchStep = "country" | "eu_default";

export type LookupResult =
  | { found: true; factor: Factor; set: FactorSet; step: MatchStep }
  | {
      found: false;
      reason: "unfactored";
      key: string;
      region: Region;
      year: number;
      unit?: string;
    };

export interface LookupQuery {
  key: string;
  region: Region;
  /** The activity year (from the activity period). */
  year: number;
  /** Only factors that can convert this unit (for example litres) are considered. */
  unit?: string;
  /** Restrict to these sets, for example the sets pinned to a calculation run. */
  setIds?: ReadonlyArray<string>;
}

function candidates(setIds: ReadonlyArray<string> | undefined): FactorSet[] {
  const sets = setIds
    ? setIds.map((id) => {
        const set = getFactorSet(id);
        if (!set) throw new Error(`Unknown factor set: ${id}`);
        return set;
      })
    : [...FACTOR_SETS];
  return sets.filter((s) => s.meta.status === "published");
}

function pickByYear<T extends { set: FactorSet }>(matches: T[], year: number): T | undefined {
  const older = matches.filter((m) => m.set.meta.year <= year);
  if (older.length > 0) {
    return older.reduce((best, m) =>
      m.set.meta.year > best.set.meta.year ||
      (m.set.meta.year === best.set.meta.year && m.set.meta.version > best.set.meta.version)
        ? m
        : best,
    );
  }
  return matches.reduce<T | undefined>(
    (best, m) =>
      !best || Math.abs(m.set.meta.year - year) < Math.abs(best.set.meta.year - year) ? m : best,
    undefined,
  );
}

export function findFactor(query: LookupQuery): LookupResult {
  const sets = candidates(query.setIds);
  const steps: ReadonlyArray<[MatchStep, Region]> =
    query.region === "EU27"
      ? [["eu_default", "EU27"]]
      : [
          ["country", query.region],
          ["eu_default", "EU27"],
        ];

  for (const [step, region] of steps) {
    const matches = sets.flatMap((set) =>
      set.factors
        .filter(
          (f) =>
            f.key === query.key &&
            f.region === region &&
            (query.unit === undefined || supportsUnit(f, query.unit)),
        )
        .map((factor) => ({ factor, set })),
    );
    const best = pickByYear(matches, query.year);
    if (best) return { found: true, factor: best.factor, set: best.set, step };
  }
  return {
    found: false,
    reason: "unfactored",
    key: query.key,
    region: query.region,
    year: query.year,
    ...(query.unit === undefined ? {} : { unit: query.unit }),
  };
}

/** The citation behind a factor, for the audit trail shown next to every number. */
export function citationsFor(factor: Factor, set: FactorSet) {
  const keys =
    factor.kind === "fuel"
      ? [
          factor.cite.ncv,
          factor.cite.co2,
          factor.cite.ch4n2o,
          factor.cite.volume,
          factor.cite.gcv,
        ].filter((k): k is string => k !== undefined)
      : [factor.cite];
  return [...new Set(keys)].map((k) => {
    const c = set.meta.citations[k];
    if (!c) throw new Error(`Factor ${factor.key} cites unknown source ${k} in ${set.meta.id}`);
    return c;
  });
}
