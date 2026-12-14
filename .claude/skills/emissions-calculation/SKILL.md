---
name: emissions-calculation
description: Rules for the deterministic GHG calculation engine (packages/calc) and emission factor datasets (packages/factors). Use when writing or changing emission calculations, factor loading/versioning, unit conversions, Scope 1/2/3 aggregation, intensity metrics, or golden-dataset tests.
---

# Emissions calculation engine

## Hard rules

1. **Pure and deterministic.** `packages/calc` has no I/O, no `Date.now()`, no randomness and no AI calls. Inputs and outputs are plain typed objects.
2. **Use decimal arithmetic.** Use `decimal.js` (`Decimal`) for every quantity, spend and kg CO₂e. Convert to `number` only at the render layer.
3. **Use typed units.** Use the `Quantity<U extends Unit>` type. Conversions only go through `convert(q, toUnit)`. Unknown or mismatched units throw.
4. **Every output line carries provenance.** Each line has `{sourceType, sourceId, categoryCode, scope, s3Category?, method, qualityTier, quantity?, unit?, spendEur?, factorId, factorSetVersion, kgCo2e}`.
5. **Factor lookup cascade** (record which step matched):
   1. supplier-specific
   2. activity factor for the country and year
   3. activity factor for the EU/UK default and year
   4. spend-based EEIO factor for the country and sector, deflated to the factor base year (HICP)
   5. spend-based EU average
   6. no factor → line flagged `unfactored`, excluded from totals, surfaced in the UI
6. **Choose the factor year by the activity period.** Use the latest factor set whose year is ≤ the activity year, or the nearest one if there's none. Never mix sets within one run.
7. **Use GWP100 AR6** for CH₄ and N₂O, and for refrigerants (F-gases).
8. **Scope 2:**
   - Always compute **location-based** (the Bulgarian grid factor).
   - Compute **market-based** if a supplier factor or GoO is given, otherwise use the AIB residual mix.
   - Never add the two together.
9. **Avoid double counting.** A transaction with linked activity data uses the activity quantity, not the spend. An excluded transaction produces no line.
10. **Snapshot immutability.** A report stores the run ID. Recalculating creates a new run and never mutates old lines.

## Quality tiers

| Tier | Method | UI label (EN / BG) |
|---|---|---|
| 1 | supplier-specific | Supplier data / Данни от доставчик |
| 2 | activity-based | Measured activity / Измерена дейност |
| 3 | hybrid (spend → quantity) | Estimated quantity / Изчислено количество |
| 4 | spend-based | Spend estimate / Оценка по разходи |

## Metrics

- `totalTco2e = Σ kgCo2e / 1000` (Scope 1 + 2 location + 3 if included; state which)
- `intensityRevenue = totalTco2e / (revenueEur / 1_000_000)`, in tCO₂e per €M
- `intensityEmployee = totalTco2e / employeesFte`
- `energyMwh`, `renewableSharePct`, from activity records with an energy unit

## Factor datasets

- Loaders in `packages/factors/loaders/{desnz,eea,aib,exiobase}.ts` produce normalised rows. See `references/factor-sources.md`.
- Every published set is immutable. A correction creates a new version. Store the licence and attribution text.
- The admin UI shows a diff between versions before publishing.

## Tests required for any change

- [ ] Golden datasets in `packages/calc/__golden__/` (5 fictional SMEs, hand-calculated in a spreadsheet stored next to them). Tolerance ±0.5% on totals, exact on line counts.
- [ ] Property tests (fast-check): totals equal the sum of lines; scaling an input scales the output linearly; unit round-trips.
- [ ] A test for each cascade step and the `unfactored` path.
- [ ] Then run the `emissions-auditor` agent.
