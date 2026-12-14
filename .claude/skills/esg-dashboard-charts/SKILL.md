---
name: esg-dashboard-charts
description: Chart, KPI tile and dashboard rules for the ESG CRM (Recharts + ECharts wrappers in packages/ui/charts). Use before writing or changing any chart, graph, stat tile, progress ring, Sankey, heatmap, benchmark visual, dashboard layout, or chart colours - in the web app or in PDF reports.
---

# ESG dashboard & chart rules

Also load the built-in **`dataviz`** skill for the general method. This skill adds project-specific decisions. Screen layouts are in `docs/plan/05-design-system-dashboards.md`.

## Fixed project decisions

1. **Scope colours are fixed everywhere:**
   - Scope 1 = categorical slot 1 (blue `#257de0` / dark `#338ced`)
   - Scope 2 = slot 2 (orange `#f47230` / `#e76624`)
   - Scope 3 = slot 3 (aqua `#00b894` / `#00a888`)

   They never change with filters.
2. **Other categorical series** use slots 4–8 in fixed order. More than 8 series → "Other" (Друго) or small multiples. Never generate new colours.
3. **Status colours** (good / warning / serious / critical) are only for status and deltas, always with an icon + text. ESG bands A–E use a single-hue ordinal ramp, with the letter always shown.
4. **"Lower is better" for emissions.** A negative delta is "good". The delta text says it explicitly ("−12% спрямо 2025").
5. **One y-axis only.** For emissions and spend together, use two charts.
6. **Units in labels:** `тCO₂e` / `tCO₂e`, `MWh`, `€`. Format through `packages/i18n/format.ts`, never by hand.
7. **Every chart wrapper:**
   - takes typed data and the locale
   - has a `title`, a `description` (for screen readers) and an ⓘ methodology tooltip
   - has a hover tooltip, and a crosshair on time series
   - has a "Show as table" toggle and a CSV/PNG download
   - has empty, loading (skeleton) and error states
   - supports `mode: 'web' | 'print'` (print: no animation, SVG renderer, fixed size, high contrast)
8. **Click to drill down.** Clicking a bar or segment navigates to the filtered line-item list.
9. **Animate only on first load**, never on filter changes. Respect `prefers-reduced-motion`.
10. **Benchmarks** appear only when the scoring layer says `n ≥ 10`.

## Chart choice

| Data job | Use | Library |
|---|---|---|
| Single headline number | `KpiTile` (value, unit, delta, sparkline) | Recharts (sparkline) |
| Scope split (≤ 3–4 parts) | `ScopeDonut` or a 100% bar | Recharts |
| Monthly emissions by scope | `StackedMonthly` | Recharts |
| Top categories | `TopCategories` (sorted horizontal bars, top 9 + Other) | Recharts |
| Category → scope flow | `SankeyFlow` | ECharts |
| Benchmark vs sector | `BulletBenchmark` | Custom SVG + d3-scale |
| Target pathway | `TargetPathway` (actual solid, target dashed) | Recharts |
| Completeness | `CompletenessRing` | Recharts RadialBar |
| Data-quality mix | `QualityMix` (100% stacked bar, tiers 1–4 on a sequential ramp) | Recharts |
| Site × month intensity | `Heatmap` (sequential blue) | ECharts |
| Scope 3 category structure | `Treemap` | ECharts |
| Portfolio score distribution (bank/partner) | Histogram | Recharts |
| Request funnel (bank/buyer) | Horizontal funnel bars | Recharts |

## Checklist before done

- [ ] Palette unchanged, or re-validated with the dataviz `validate_palette.js` (light and dark)
- [ ] Legend for ≥ 2 series, direct labels where ≤ 4
- [ ] Tooltip, table view, keyboard focus on marks or the table
- [ ] Renders in BG and EN without label collisions (BG labels are longer)
- [ ] Storybook story in light, dark, BG, EN, empty and loading states
- [ ] Print mode checked in the PDF
- [ ] Rendered and looked at (screenshot), not just compiled
