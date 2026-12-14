---
name: transaction-categorization
description: How to categorise bank/ledger transactions into ESG emission categories using rules plus the Claude API (structured outputs, batches, prompt caching), the review queue, learned rules and the evaluation set. Use when working on packages/ai categorisation, prompts, the review UI logic, or AI evals.
---

# Transaction categorisation

## Pipeline (in order; stop at the first decision)

1. **Normalise:** clean the description (strip card numbers, dates, terminal IDs), normalise the counterparty (lower-case, transliterate Cyrillic↔Latin for matching, strip legal suffixes like ЕООД/ООД/АД/EOOD/OOD/AD).
2. **Exclusion rules:** salaries, social security and taxes (НАП, НОИ), VAT payments, loan principal and interest, internal transfers, card top-ups, refunds. These are marked `excluded` with a reason.
3. **Org rules** (learned from user overrides), then **global rules**: counterparty dictionary (e.g. known BG fuel stations, utilities, telcos, airlines), MCC codes.
4. **Claude** for everything left. Results with confidence < 0.85 go to the review queue.

## Claude call design

- **Model:** `claude-opus-5-5` by default. A cheaper model (e.g. `claude-haiku-5-5`) may be used only after it matches accuracy on the eval set *and* the product owner approves it.
- **Bulk:** use the Message Batches API for imports above ~200 rows (50% cost). Use synchronous calls for small interactive batches (≤ 50 rows per request).
- **Structured outputs:** `output_config.format` with a JSON schema. `category_code` is an **enum of the current taxonomy codes** plus `"unknown"`. Include `confidence` (0–1), `reason` (≤ 20 words, in the user's locale), `is_emission_relevant` and an optional `quantity_hint`.
- **Prompt caching:** the system prompt contains the taxonomy (codes + BG/EN descriptions + examples) and ~40 few-shot examples. Keep it byte-stable and put a cache breakpoint after it. Volatile rows go last.
- **Thinking/effort:** adaptive thinking, `effort: "low"` for categorisation.
- **Safety:** check `stop_reason` (handle `refusal` and `max_tokens`). Enable the server-side fallbacks option. Validate every item with Zod. If an item is invalid, retry once, then send it to review.
- **Privacy:** send only `{id, date, amount_band, currency, description_clean, counterparty_norm, mcc}`. No IBANs, and no personal names where they can be masked.
- **Versioning:** each result stores `model` and `prompt_version`. Changing the prompt bumps the version and requires an eval run.
- Use the official `@anthropic-ai/sdk`. Before writing SDK code, load the `claude-api` skill for current API shapes.

## Review & learning

- When a user overrides a category, offer "Apply to all from this counterparty". That creates a `categorization_rules` row (org scope) and re-applies it to past rows.
- Overrides are logged to `ai_feedback` and sampled weekly into the eval set after anonymisation.

## Evaluation (required before any prompt or model change)

- Dataset: `packages/ai/evals/transactions.v{n}.jsonl`, with ≥ 2,000 labelled rows. The mix is BG Cyrillic, Latin-transliterated and EN descriptions, from 6 sectors.
- Metrics: accuracy, macro-F1, **scope accuracy** (target ≥ 95%), exclusion precision, cost per 1k rows, p95 latency.
- Gate: no metric regresses more than 1 point. The report is saved to `ai_eval_runs`.

## Taxonomy

Lives in `packages/factors/taxonomy.yaml`. See `references/taxonomy-starter.md`. Each code maps to a scope, an S3 category and a factor key (see the `emissions-calculation` skill).
