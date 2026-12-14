import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  categorize,
  createClaudeCategorizer,
  type AiCategorizer,
  type Decision,
  type TransactionInput,
} from "@esg/ai";
import type { Locale } from "@esg/i18n";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// PostgREST returns at most 1000 rows per request (supabase/config.toml max_rows).
const MAX_PER_RUN = 1000;
const APPLY_BATCH = 500;

/** Claude, when the server has an API key; otherwise null and people decide instead. */
export function aiCategorizer(): AiCategorizer | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  return createClaudeCategorizer(new Anthropic());
}

export function toItem(d: Decision, status: Decision["status"] = d.status) {
  return {
    transaction_id: d.transactionId,
    category_code: d.categoryCode,
    source: d.source,
    status,
    confidence: d.confidence,
    reason: d.reason,
    model: d.model,
    prompt_version: d.promptVersion,
    rule_id: d.ruleId,
  };
}

export async function applyDecisions(supabase: Supabase, items: object[]): Promise<boolean> {
  for (let i = 0; i < items.length; i += APPLY_BATCH) {
    const { error } = await supabase.rpc("apply_categorizations", {
      items: items.slice(i, i + APPLY_BATCH),
    });
    if (error) return false;
  }
  return true;
}

export interface CategorizeOutcome {
  decided: number;
  needsReview: number;
  stillPending: number;
  aiFailed: boolean;
}

/**
 * Categorises the company's pending transactions. With `rulesOnly`, only rule matches are
 * stored and the rest stay pending for a later Claude run (used right after an import, so
 * the summary appears at once); without Claude configured the rest go to review straight away.
 */
export async function categorizePending(
  supabase: Supabase,
  organizationId: string,
  locale: Locale,
  { rulesOnly = false }: { rulesOnly?: boolean } = {},
): Promise<CategorizeOutcome> {
  const ai = aiCategorizer();
  const [{ data: rows }, { data: rules }] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "id, booked_at, amount, currency, direction, description, counterparty_name, counterparty_norm, mcc",
      )
      .eq("organization_id", organizationId)
      .eq("categorization_status", "pending")
      .order("booked_at")
      .limit(MAX_PER_RUN),
    supabase
      .from("categorization_rules")
      .select("id, counterparty_norm, category_code")
      .eq("organization_id", organizationId),
  ]);
  const items: TransactionInput[] = (rows ?? []).map((r) => ({
    id: r.id as string,
    bookedAt: r.booked_at as string,
    amount: String(r.amount),
    currency: r.currency as string,
    direction: r.direction as "in" | "out",
    description: r.description as string | null,
    counterpartyName: r.counterparty_name as string | null,
    counterpartyNorm: r.counterparty_norm as string | null,
    mcc: r.mcc as string | null,
  }));
  if (items.length === 0) return { decided: 0, needsReview: 0, stillPending: 0, aiFailed: false };
  const orgRules = (rules ?? []).map((r) => ({
    id: r.id as string,
    counterpartyNorm: r.counterparty_norm as string,
    categoryCode: r.category_code as string,
  }));
  const deferAi = rulesOnly && ai !== null;
  const { decisions, aiError } = await categorize(items, {
    orgRules,
    ai: deferAi ? null : ai,
    locale,
  });
  // When Claude runs later, leave its share pending instead of sending it to review now.
  const kept = deferAi ? decisions.filter((d) => d.source !== "ai") : decisions;
  await applyDecisions(
    supabase,
    kept.map((d) => toItem(d)),
  );
  return {
    decided: kept.filter((d) => d.status === "auto").length,
    needsReview: kept.filter((d) => d.status === "needs_review").length,
    stillPending: items.length - kept.length,
    aiFailed: aiError !== null,
  };
}
