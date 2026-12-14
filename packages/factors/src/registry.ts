// Every factor set the platform knows. Published sets are immutable: a correction is a new set
// with a new id and version, and sets.lock.json makes any edit to a published set fail the tests.
import { AIB_RESIDUAL_MIX_2025_V1 } from "./sets/aib-residual-mix";
import { BG_NID_2026_V1 } from "./sets/bg-nid-2026";
import { EEA_GRID_2024_V1 } from "./sets/eea-grid";
import { EEA_GRID_2025_V1 } from "./sets/eea-grid-2025";
import { EXIOBASE_382_2019_V1 } from "./sets/exiobase-382-2019";
import { IPCC_2006_FUELS_V1 } from "./sets/ipcc-2006-fuels";
import type { FactorSet } from "./types";

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

export const FACTOR_SETS: ReadonlyArray<FactorSet> = deepFreeze([
  IPCC_2006_FUELS_V1,
  EEA_GRID_2024_V1,
  AIB_RESIDUAL_MIX_2025_V1,
  BG_NID_2026_V1,
  EEA_GRID_2025_V1,
  EXIOBASE_382_2019_V1,
]);

export function getFactorSet(id: string): FactorSet | undefined {
  return FACTOR_SETS.find((s) => s.meta.id === id);
}

/** Canonical JSON (sorted keys) used to fingerprint a set. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
