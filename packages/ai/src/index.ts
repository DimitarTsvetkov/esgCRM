// @esg/ai: transaction categorisation (rules, then Claude, then human review).
export { amountBand, cleanDescription } from "./clean";
export { createClaudeCategorizer, MODEL, type AiAnswer, type AiCategorizer } from "./claude";
export { categorize } from "./pipeline";
export { PROMPT_VERSION } from "./prompt";
export { applyGlobalRules, applyOrgRules, GLOBAL_RULES, RULES_VERSION } from "./rules";
export * from "./types";
