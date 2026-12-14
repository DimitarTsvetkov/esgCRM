// @esg/calc: emission and scoring engine (pure TypeScript, no I/O).
// Rule: all stored or summed values use Decimal, never JS number.
import Decimal from "decimal.js";

export { Decimal };

/** Sums values exactly. Accepts strings or Decimals so callers never pass floats by accident. */
export function sumExact(values: ReadonlyArray<Decimal | string>): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(v), new Decimal(0));
}

export * from "./engine";
export * from "./scoring";
export * from "./action-library";
