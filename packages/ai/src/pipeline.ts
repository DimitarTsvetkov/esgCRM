// The categorisation pipeline (transaction-categorization skill): company rules, then built-in
// rules, then Claude; whatever is unsure or undecided waits for a person.
import type { AiCategorizer } from "./claude";
import { applyGlobalRules, applyOrgRules } from "./rules";
import { REVIEW_THRESHOLD, type Decision, type OrgRule, type TransactionInput } from "./types";

export async function categorize(
  items: readonly TransactionInput[],
  options: { orgRules: readonly OrgRule[]; ai: AiCategorizer | null; locale: "bg" | "en" },
): Promise<{ decisions: Decision[]; aiError: unknown }> {
  const decisions: Decision[] = [];
  const forAi: TransactionInput[] = [];
  for (const t of items) {
    const ruled = applyOrgRules(t, options.orgRules) ?? applyGlobalRules(t);
    if (ruled) decisions.push(ruled);
    else forAi.push(t);
  }
  let answers = new Map<string, { categoryCode: string; confidence: number; reason: string }>();
  let aiError: unknown = null;
  if (options.ai && forAi.length > 0) {
    try {
      answers = await options.ai.categorize(forAi, options.locale);
    } catch (error) {
      aiError = error;
    }
  }
  for (const t of forAi) {
    const a = answers.get(t.id);
    const sure =
      a !== undefined && a.categoryCode !== "unknown" && a.confidence >= REVIEW_THRESHOLD;
    decisions.push({
      transactionId: t.id,
      categoryCode: a?.categoryCode ?? "unknown",
      source: "ai",
      status: sure ? "auto" : "needs_review",
      confidence: a?.confidence ?? 0,
      reason: a?.reason ?? null,
      model: a ? (options.ai?.model ?? null) : null,
      promptVersion: a ? (options.ai?.promptVersion ?? null) : null,
      ruleId: null,
    });
  }
  return { decisions, aiError };
}
