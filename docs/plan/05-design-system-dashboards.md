# 05: Design system & dashboards

## 1. Design principles

1. **Calm, trustworthy, fresh.** Mostly neutral surfaces, with one confident brand green used sparingly. Data colours come from a validated palette, not from the brand.
2. **The numbers come first.** Every screen answers one question in its first row: KPI tiles with a big number, a unit, a delta vs the last period and a sparkline.
3. **Explain everything.** Every figure has an ⓘ tooltip (what it is, how it's calculated, the data quality) and a drill-down to its line items.
4. **Progress motivates.** Completeness rings, a section checklist and a "next best action" card keep SMEs moving.
5. **Bilingual by design.** Bulgarian strings run about 15–30% longer than English. Layouts flex and never truncate key labels.
6. **Accessible.** WCAG 2.2 AA, keyboard navigation, visible focus, no information carried by colour alone, light and dark themes.

## 2. Tokens (starting point; tune in Figma)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--brand-600` | `#0F7B5A` (deep green) | `#2BB487` | Primary buttons, active nav, links |
| `--brand-50` | `#E9F7F1` | `#0E2A21` | Selected rows, subtle highlights |
| `--surface-0` | `#F7F8F7` | `#0F1211` | App background |
| `--surface-1` | `#FFFFFF` | `#191919` | Cards, chart surface |
| `--text-primary` | `#191919` | `#EFEFEF` | |
| `--text-secondary` | `#666666` | `#9C9C9C` | |
| `--border` | `#E5E7E6` | `#2A2E2C` | |
| Radius | 12px cards, 8px inputs, 999px pills | | |
| Font | **Inter** (full Cyrillic support), tabular numbers for figures (`font-variant-numeric: tabular-nums`) | | |
| Spacing | 4px base grid. Cards have 24px padding, dashboard gap 16–24px. | | |
| Icons | **Lucide** | | |

### Data palette (validated; from the dataviz skill's reference instance)

Categorical, in **fixed order** (light / dark):

1. blue `#257de0` / `#338ced`
2. orange `#f47230` / `#e76624`
3. aqua `#00b894` / `#00a888`
4. yellow `#f2a600` / `#d28e05`
5. magenta `#ee7fac` / `#e24d8b`
6. green `#008a17` / `#0aac23`
7. violet `#6a4ce2` / `#9887ef`
8. red `#ec4647` / `#eb6263`

**Fixed meaning for scopes everywhere (never repaint):**

- **Scope 1** = slot 1 (blue)
- **Scope 2** = slot 2 (orange)
- **Scope 3** = slot 3 (aqua)

Slots 1–3 are also the ones that pass the all-pairs colourblind check.

- **Sequential (heatmaps):** a single blue ramp from `#cce3fd` to `#0e3d7e`.
- **Diverging (better/worse vs benchmark):** blue ↔ red with a grey midpoint.
- **Status (reserved, always with an icon and a label):** good `#0aac23`, warning `#fbb315`, serious `#f18a59`, critical `#dc3c3d`.
- **ESG score bands A–E:** an ordinal single-hue ramp (brand green), *not* the traffic-light status colours. The band letter is always printed.

> Re-run `validate_palette.js` from the dataviz skill if you change any data colour.

## 3. App shell

```
┌────────────────────────────────────────────────────────────────────────────┐
│ [Logo]  Org switcher ▾   Period: 2026 ▾   Site: All ▾   🔍  🔔  BG|EN  👤  │
├──────────┬─────────────────────────────────────────────────────────────────┤
│ Табло    │                                                                 │
│ Данни    │                     page content                                │
│ Преглед  │                                                                 │
│ Въпросник│                                                                 │
│ Цели     │                                                                 │
│ Отчети   │                                                                 │
│ CRM*     │   * CRM, Requests and Clients appear by workspace type          │
│ Настройки│                                                                 │
└──────────┴─────────────────────────────────────────────────────────────────┘
```

## 4. SME dashboard: layout & chart choices

```
Row 1  KPI tiles (6):  Total tCO2e │ Intensity tCO2e/€M │ tCO2e/employee │ ESG score (band) │ Completeness % │ YoY Δ
Row 2  [Monthly emissions, stacked bars by scope — 8 cols] [Scope split, donut + legend — 4 cols]
Row 3  [Top 10 categories, horizontal bars — 6 cols]       [Category → Scope flow, Sankey — 6 cols]
Row 4  [Energy mix: renewable vs not, 100% bar + MWh — 4]  [Data quality mix, stacked 100% bar — 4] [Benchmark vs sector, bullet — 4]
Row 5  [Target pathway: actual vs target line — 8 cols]    [Next best actions list — 4 cols]
Row 6  [VSME section progress: checklist with mini progress bars — 12 cols]
```

| Metric / question | Chart form | Notes |
|---|---|---|
| Headline totals | **Stat tile** (hero number + unit + delta + sparkline) | Delta arrow plus text ("−12% vs 2025"). Lower emissions = good, coloured with the status palette *and* an icon. |
| Scope split (part-to-whole, 3 parts) | **Donut** with direct labels, or a 100% horizontal bar | At most 3–4 segments, with the total in the centre |
| Emissions over months by scope | **Stacked bar** (12 bars) | 2px gaps, rounded top, crosshair tooltip with per-scope values and total |
| Top categories | **Horizontal bar**, sorted | Fold everything after the top 9 into "Other" |
| Where emissions come from → which scope | **Sankey** (ECharts) | Category on the left → scope on the right. Hover highlights the path. |
| Energy renewable share | **100% bar** + MWh number | |
| Data-quality mix | **Stacked 100% bar** by method tier | Teaches users to upgrade their data |
| Benchmark vs sector | **Bullet chart** (company value vs sector median and quartile band) | Shown only when n ≥ 10 peers |
| Target pathway | **Line** (actual, solid) + **line** (target path, dashed) + base-year marker | One y-axis only |
| ESG E/S/G sub-scores | **Horizontal bars** 0–100, or 3 radial gauges | Prefer bars: easier to compare. A radar chart only as an optional extra. |
| Completeness | **Radial progress ring** (single value) | |
| Site comparison | Small multiples, or a **heatmap** (site × month, sequential blue) | |

**Interaction rules:**

- Hover tooltip on every mark.
- Click to drill down to the filtered transaction or line list.
- A "Show as table" toggle on every chart.
- Download as PNG and CSV.
- The filter row is shared across the whole page.
- An empty state with a call to action ("Upload a bank statement to see your emissions").

## 5. Other key screens

| Screen | Key UI elements |
|---|---|
| **Onboarding wizard** | Stepper, large friendly inputs, NACE combobox, illustration per step, "Why we ask" side note |
| **Data inbox** | Drag & drop zone, import cards with status, a progress bar while processing, an error drawer with downloadable error rows |
| **Transaction review** | Tabs (Needs review / Auto / Excluded), a dense TanStack table, a confidence pill, category combobox, bulk actions bar, a side panel with the AI reason and "apply rule to counterparty" |
| **Questionnaire** | Left: section list with status icons and % done. Centre: form with help text. Right: evidence and comments panel. Autosave indicator. |
| **Targets & actions** | Pathway chart, action cards (est. reduction, cost band €–€€€, effort), a Kanban by status |
| **Reports** | Report cards (ESG Passport, VSME), version history, issue/revoke, share-link manager with view counts, live preview |
| **Public verify page** | Minimal: company, period, status badge (Valid / Superseded / Revoked / Expired), headline figures, issue and expiry dates, a "how this was prepared" link |
| **Partner portal** | Portfolio KPIs (clients, reports issued, average completeness), a Kanban by stage, a client table with score and completeness bars, bulk actions |
| **Bank / buyer portfolio** | Request tracker funnel (sent → opened → submitted → accepted), a score distribution histogram, roll-up emissions, risk flags list |

## 6. ESG Passport layout (A4, 2 pages)

**Page 1:**

- Header: logo, „ESG паспорт / ESG Passport", company, ЕИК, period
- KPI band: total tCO₂e, intensity, per employee, energy MWh, renewable %
- Scope donut + top categories bar
- ESG score band with E/S/G bars
- QR code + verification code + issue and expiry dates

**Page 2:**

- Policies and certifications checklist
- Actions taken and planned
- Methodology summary (standards, factor sources and years, data-quality mix)
- Disclaimer
- Partner/assurer block, if any

## 7. Motion & feel

- 150–200 ms ease-out transitions. Charts animate once on first load, not on every filter change.
- Skeleton loaders that match the final layout. Optimistic UI for categorisation edits.
- A small celebration (a confetti-free checkmark animation) when the first report is issued.

## 8. Design deliverables to produce

1. A Figma file: tokens, components, 12 key screens in BG (the primary language) and EN
2. A Storybook with every component and chart wrapper, in light and dark, BG and EN
3. Chart wrapper components in `packages/ui/charts`: `KpiTile`, `ScopeDonut`, `StackedMonthly`, `TopCategories`, `SankeyFlow`, `BulletBenchmark`, `TargetPathway`, `CompletenessRing`, `QualityMix`, `Heatmap`. Each one takes typed data, has a table fallback, and works in both web and print mode.
