// SME size categories, Commission Recommendation 2003/361/EC, Annex, Article 2:
//   micro:  < 10 staff and turnover or balance sheet total <= EUR 2 million
//   small:  < 50 staff and turnover or balance sheet total <= EUR 10 million
//   medium: < 250 staff and turnover <= EUR 50 million or balance sheet total <= EUR 43 million
// We only ask for staff and turnover, so the result is a suggestion the user can change.
import Decimal from "decimal.js";

export type SizeBand = "micro" | "small" | "medium" | "large";

export function suggestSizeBand(input: {
  headcount?: number | null;
  turnoverEur?: string | null;
}): SizeBand | null {
  const { headcount } = input;
  const turnover =
    input.turnoverEur != null && input.turnoverEur !== "" ? new Decimal(input.turnoverEur) : null;
  if (headcount == null && turnover == null) return null;
  const fits = (maxStaff: number, maxTurnoverEur: number) =>
    (headcount == null || headcount < maxStaff) &&
    (turnover == null || turnover.lessThanOrEqualTo(maxTurnoverEur));
  if (fits(10, 2_000_000)) return "micro";
  if (fits(50, 10_000_000)) return "small";
  if (fits(250, 50_000_000)) return "medium";
  return "large";
}
