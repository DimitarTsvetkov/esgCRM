// Built-in rules (the same for every company). They catch the payments whose category is clear
// from the words alone, so they cost nothing and never leave our servers. Matching is on the
// description and counterparty, case-insensitive, in Bulgarian and English.
// Rules are deliberately narrow: when in doubt a payment goes to Claude or to a person.
import { normalizeCounterparty } from "@esg/ingest";
import type { Decision, OrgRule, TransactionInput } from "./types";

export const RULES_VERSION = "global-rules-v1";

interface GlobalRule {
  code: string;
  test: (text: string) => boolean;
  confidence: number;
}

// Order matters: exclusions first (a "такса" in a tax payment is a tax, not a bank fee).
// \b does not work with Cyrillic in JavaScript, so word edges use (^|[^\p{L}]).
// S: word stems ("заплат" matches "заплати", "заплата"). A: whole words only, for short
// abbreviations ("нап" must not match "напитки").
const S = (stems: string) => new RegExp(`(^|[^\\p{L}])(${stems})`, "iu");
const A = (words: string) => new RegExp(`(^|[^\\p{L}\\d])(${words})(?=$|[^\\p{L}\\d])`, "iu");
const any =
  (...patterns: RegExp[]) =>
  (text: string) =>
    patterns.some((p) => p.test(text));

export const GLOBAL_RULES: readonly GlobalRule[] = [
  {
    code: "excluded.payroll",
    test: any(S("заплат|работна заплата|аванс заплата|salar|payroll|wages")),
    confidence: 0.95,
  },
  {
    code: "excluded.tax",
    test: any(
      A("нап|нои|ддс|дзпо|доо|тбо"),
      S(
        "данък|данъци|vat payment|осигуровк|осиг\\.|здравн[аи] осиг|местни данъци|такса битови отпадъци",
      ),
    ),
    confidence: 0.95,
  },
  {
    code: "excluded.loan",
    test: any(
      S(
        "погасяване на кредит|вноска по кредит|главница|лихва по кредит|loan repayment|loan instal",
      ),
    ),
    confidence: 0.9,
  },
  {
    code: "excluded.transfer",
    test: any(
      S(
        "собствена сметка|собствени сметки|вътрешен превод|own account|internal transfer|between own accounts",
      ),
    ),
    confidence: 0.9,
  },
  { code: "fuel.diesel", test: any(S("дизел|diesel")), confidence: 0.9 },
  {
    code: "fuel.petrol",
    test: any(S("бензин(?!остан)|petrol|unleaded"), A("a95|а95|a98|а98|a100|а100")),
    confidence: 0.9,
  },
  { code: "fuel.lpg_vehicle", test: any(S("автогаз|пропан"), A("lpg")), confidence: 0.9 },
  {
    code: "heat.district",
    test: any(S("топлофикация|топлоенерги|парно отопление|district heating")),
    confidence: 0.9,
  },
  { code: "heat.natural_gas", test: any(S("природен газ|natural gas")), confidence: 0.9 },
  {
    code: "electricity.grid",
    test: any(S("ел\\. ?енергия|електроенергия|електрическа енергия|electricity")),
    confidence: 0.9,
  },
  { code: "water.supply", test: any(S("водоснабдяване|water supply"), A("вик")), confidence: 0.9 },
  {
    code: "travel.air",
    test: any(S("самолетен билет|самолетни билети|airline|air ticket|flight ticket")),
    confidence: 0.9,
  },
  { code: "travel.hotel", test: any(S("хотел|нощувк|hotel|accommodation")), confidence: 0.88 },
  { code: "freight.road", test: any(S("куриер|courier|спедиция|freight")), confidence: 0.88 },
  {
    code: "rent.premises",
    test: any(S("наем на офис|наем на склад|наем за|месечен наем|office rent|rent for")),
    confidence: 0.88,
  },
  {
    code: "insurance_finance",
    test: any(
      S(
        "такса обслужване|месечна такса|такса превод|банкова такса|комисиона|bank fee|account fee|застраховк|insurance",
      ),
    ),
    confidence: 0.88,
  },
];

/** Money in (sales, refunds) is never part of the company's own emissions. */
function incomeDecision(t: TransactionInput): Decision | null {
  if (t.direction !== "in") return null;
  return decision(
    t,
    "excluded.income",
    "rule_global",
    0.95,
    "Incoming payment",
    RULES_VERSION,
    null,
  );
}

function decision(
  t: TransactionInput,
  code: string,
  source: Decision["source"],
  confidence: number,
  reason: string | null,
  promptVersion: string | null,
  ruleId: string | null,
): Decision {
  return {
    transactionId: t.id,
    categoryCode: code,
    source,
    status: "auto",
    confidence,
    reason,
    model: null,
    promptVersion,
    ruleId,
  };
}

/** The company's own rule for this counterparty, if any. */
export function applyOrgRules(t: TransactionInput, rules: readonly OrgRule[]): Decision | null {
  const norm = t.counterpartyNorm ?? normalizeCounterparty(t.counterpartyName);
  if (!norm) return null;
  const rule = rules.find((r) => r.counterpartyNorm === norm);
  return rule ? decision(t, rule.categoryCode, "rule_org", 1, "Company rule", null, rule.id) : null;
}

/** The first built-in rule that matches, if any. */
export function applyGlobalRules(t: TransactionInput): Decision | null {
  const income = incomeDecision(t);
  if (income) return income;
  const text = `${t.description ?? ""} ${t.counterpartyName ?? ""}`;
  const rule = GLOBAL_RULES.find((r) => r.test(text));
  return rule
    ? decision(
        t,
        rule.code,
        "rule_global",
        rule.confidence,
        `Matched "${rule.code}" words`,
        RULES_VERSION,
        null,
      )
    : null;
}
