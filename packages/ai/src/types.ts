// What the categoriser needs to know about a transaction, and what it decides.

export interface TransactionInput {
  id: string;
  bookedAt: string;
  amount: string;
  currency: string;
  direction: "in" | "out";
  description: string | null;
  counterpartyName: string | null;
  counterpartyNorm: string | null;
  mcc: string | null;
}

export type DecisionSource = "rule_org" | "rule_global" | "ai";
export type DecisionStatus = "auto" | "needs_review";

export interface Decision {
  transactionId: string;
  categoryCode: string;
  source: DecisionSource;
  status: DecisionStatus;
  confidence: number;
  reason: string | null;
  model: string | null;
  promptVersion: string | null;
  ruleId: string | null;
}

/** A company's learned rule: payments to this counterparty go to this category. */
export interface OrgRule {
  id: string;
  counterpartyNorm: string;
  categoryCode: string;
}

/** Below this confidence a decision waits for a person (transaction-categorization skill). */
export const REVIEW_THRESHOLD = 0.85;
