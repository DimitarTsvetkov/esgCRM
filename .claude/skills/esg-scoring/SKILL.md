---
name: esg-scoring
description: Methodology and implementation rules for the ESG score (E/S/G sub-scores, A–E band), data completeness meter, sector benchmarks and "how to improve" recommendations. Use when implementing or changing scoring logic, completeness calculation, benchmark aggregation or the methodology page.
---

# ESG score, completeness & benchmarks

## Principles

1. **Transparent.** Each point traces back to a datapoint or metric. The `breakdown` JSON lists every rule with its points earned and points possible.
2. **Completeness is separate from the score.** The score is computed only over answered or applicable items. Completeness is shown next to it. If completeness < 50%, show the score as "preliminary" (предварителен).
3. **Versioned.** `methodology_version` is stored with each score. The methodology page shows the version used.
4. **Not a rating.** Never call it a rating, credit score or certification. The UI label is "ESG score" (ESG оценка), with a link to the methodology.
5. **Deterministic.** Scoring lives in `packages/calc/scoring`. It's pure, tested, and uses no AI.

## Structure (v1 draft, to be tuned with the domain expert)

| Pillar | Weight | Example rules (points) |
|---|---|---|
| **E** (45%) | | Scope 1+2 calculated (10) · Scope 3 estimated (5) · share of activity-based data ≥ 50% (10) · renewable electricity share (0–15, linear) · intensity vs sector median (0–25: better than P25 = 25, worse than P75 = 0) · has a reduction target (10) · actions in progress (0–10) · environmental policy (10) · ISO 14001 / 50001 (5) |
| **S** (35%) | | H&S policy (15) · accident rate vs sector (0–20) · training hours (0–15) · gender pay gap reported (10) · collective agreement or worker consultation (10) · minimum-wage compliance (15) · human-rights / supplier code (15) |
| **G** (20%) | | Anti-corruption policy (25) · zero convictions or fines (25) · code of conduct (20) · ESG responsibility assigned to a named person (15) · whistleblowing channel (15) |

Pillar score = earned / possible over applicable rules × 100. Total = weighted sum.

**Bands:** A ≥ 80 · B 65–79 · C 50–64 · D 35–49 · E < 35.

## Completeness

`completeness = Σ weight(datapoint with status complete|approved|not_applicable) / Σ weight(required datapoints for chosen module)`. B3 datapoints carry double weight. Show it per VSME section and in total.

## Benchmarks

- Built from anonymised scores and intensities of orgs that opted in. Grouped by NACE section (letter) + size band + year.
- Show a benchmark only if **n ≥ 10** in the group (k-anonymity). Otherwise fall back to the NACE section across all sizes, or hide it.
- Store P25, median and P75. The bullet chart shows the company vs that band.

## "How to improve"

Generate candidate actions from the rules with unearned points. Rank them by (points gain × pillar weight) / effort estimate. Show the top 5 with the expected score gain. Text comes from the action library (BG/EN), not the LLM.

## Tests

Use fixture orgs with expected breakdowns, edge cases (all N/A, zero revenue, missing employees), and band boundaries.
