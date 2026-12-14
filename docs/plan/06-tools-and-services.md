# 06: Tools & services you need (charts, measuring, data, and everything else)

Legend: **MVP** = needed for Phase 1–2 · **Later** = Phase 3+ · 💶 = paid service (most have free tiers)

## 1. Charts, graphs & visual measurement UI

| Tool | What for | When |
|---|---|---|
| **Recharts** (through **shadcn/ui charts**) | Standard charts: bars, stacked bars, lines, areas, donuts, radial progress, sparklines | MVP |
| **Apache ECharts** + `echarts-for-react` | Sankey (category → scope flow), gauge, treemap (Scope 3 categories), heatmap (site × month), large datasets, SVG export for PDF | MVP |
| **Tremor** (optional) | Ready-made KPI cards, bar lists and progress bars in Tailwind style, to speed up dashboards | Optional |
| **D3** (sub-modules only: `d3-scale`, `d3-format`) | Custom scales, number formatting, the bullet chart | MVP |
| **TanStack Table** + **TanStack Virtual** | Large transaction and CRM tables with sorting, filters and pagination | MVP |
| **MapLibre GL JS** (+ OpenFreeMap or MapTiler 💶 tiles) | Site map, supplier map, EUDR plot geometry | Later |
| **deck.gl** or **Turf.js** | Geo calculations (areas, overlaps) for EUDR | Later |
| **dnd-kit** | Drag & drop for CRM Kanban and dashboard customisation | MVP (Kanban in Phase 2) |
| **Framer Motion** (Motion) | Micro-interactions, number count-ups, progress animations | MVP |
| **Lucide icons** | Icon set | MVP |
| **dataviz skill validator** (`validate_palette.js`) | Check chart colours for colourblind safety and contrast | MVP |

## 2. Measuring, units & numbers (correctness)

| Tool | What for | When |
|---|---|---|
| **decimal.js** (or `big.js`) | Exact arithmetic for money and emissions in TypeScript | MVP |
| **Postgres `numeric`** | Exact storage and aggregation | MVP |
| **Typed unit module** (our own small `packages/calc/units.ts`, or `convert-units` as a base) | kWh↔MWh, L, m³, km, kg↔t, with compile-time unit types | MVP |
| **Intl.NumberFormat / DateTimeFormat** | Locale formatting: `1 234,56` in BG vs `1,234.56` in EN | MVP |
| **date-fns** (+ `bg` locale) | Reporting periods, fiscal years, month bucketing | MVP |
| **Zod** | Validation of every input (forms, imports, AI outputs) | MVP |
| **Eurostat HICP API** | Inflation index for adjusting spend-based factors to their base year | MVP |
| **ECB exchange rates API** | Converting non-EUR transactions (USD, GBP...) to EUR | MVP |

## 3. Emission factor & ESG data sources

| Source | What for | When |
|---|---|---|
| **UK DESNZ GHG conversion factors** (annual XLSX) | Fuels, travel, freight, waste, materials | MVP |
| **EEA / national data**: Bulgarian grid intensity | Scope 2 location-based | MVP |
| **AIB European Residual Mix** | Scope 2 market-based | MVP |
| **EXIOBASE** | Spend-based Scope 3 by sector and country | MVP |
| **Climatiq API** 💶 | Large maintained factor database through an API, as an accelerator or fallback | Optional |
| **NACE Rev. 2.1 code list** (Eurostat, with BG labels from НСИ / KID) | Sector classification and benchmarks | MVP |
| **EFRAG VSME** (official datapoint list / XBRL taxonomy when available) | Questionnaire catalogue, machine-readable export | MVP |
| **Natura 2000 / protected-areas datasets** (EEA) | VSME B5 "near biodiversity-sensitive area" check via site coordinates | Later |
| **WRI Aqueduct** | Water-stress areas for VSME B6 | Later |
| **Commercial Register (Търговски регистър) data** | Company lookup by ЕИК **[verify access terms]** | Later |

## 4. Data ingestion

| Tool | What for | When |
|---|---|---|
| **Papa Parse** | CSV parsing (with encoding detection; many BG exports are Windows-1251) | MVP |
| **iconv-lite** + **chardet** | Encoding detection and conversion (CP1251 → UTF-8) | MVP |
| **SheetJS (xlsx)** or **ExcelJS** | Reading XLSX statements; writing XLSX exports | MVP |
| **fast-xml-parser** | CAMT.053 (ISO 20022) XML statements | MVP |
| MT940 parser (e.g. `mt940-js`) | Legacy SWIFT statements | MVP |
| **Open Banking aggregator** 💶 (Salt Edge / Tink / Enable Banking / Yapily / GoCardless BAD) | Automatic bank sync through AIS consent | Later |
| **Claude API (vision / PDF)** 💶 | Utility-bill and PDF-statement extraction | Later |
| **unpdf / pdfjs-dist** | Text extraction from text-based PDFs before falling back to AI | Later |

## 5. AI

| Tool | What for | When |
|---|---|---|
| **Anthropic Claude API** (`@anthropic-ai/sdk`) 💶 | Categorisation (structured outputs, batch), bill OCR, column mapping, narrative drafts, in-app assistant | MVP |
| **Message Batches API** | Bulk categorisation at 50% cost | MVP |
| **Prompt caching** | Caches the taxonomy and few-shot examples, cutting cost and latency | MVP |
| **Promptfoo** (or a custom eval script) | Regression evals on the labelled transaction set before each prompt or model change | MVP |
| **Langfuse** (EU cloud or self-hosted) or OpenTelemetry | Tracing AI calls, cost per org, quality monitoring | MVP+ |

## 6. Reports, PDF & verification

| Tool | What for | When |
|---|---|---|
| **Playwright** (headless Chromium) | HTML → PDF rendering of the ESG Passport and VSME report, reusing the React components | MVP |
| **qrcode** | QR code with the verification URL | MVP |
| **Node `crypto` (SHA-256)** | Report snapshot hash shown on the verify page | MVP |
| **pdf-lib** | Post-processing: metadata, attaching the JSON data file, merging | MVP |
| **docx** (npm) | DOCX export of the VSME report (editable) | Later |
| **XBRL tooling** (e.g. Arelle for validation) | Machine-readable VSME export if a digital taxonomy is required | Later |

## 7. Product, UX & design

| Tool | What for |
|---|---|
| **Figma** 💶 | Design system, screens, prototypes |
| **Storybook** + **Chromatic** 💶 | Component catalogue + visual regression in BG/EN, light/dark |
| **shadcn/ui + Radix** | Accessible primitives |
| **next-intl** | i18n |
| **React Email** + **Resend** 💶 | Transactional emails |
| **Cal.com** (embed) | "Book an onboarding call" for partners and banks |
| **Crisp / Intercom** 💶 | In-app support chat (BG/EN) |

## 8. Analytics, monitoring & quality measurement

| Tool | What it measures |
|---|---|
| **PostHog (EU cloud)** | Funnels (signup → first dashboard → passport), retention, feature flags, A/B tests, session replay with input masking |
| **Sentry** | Front-end and back-end errors, performance traces, slow queries |
| **Better Stack** (or UptimeRobot) | Uptime, status page, log search |
| **Vercel Speed Insights** / **Lighthouse CI** | Core Web Vitals, performance budgets |
| **axe-core** (`@axe-core/playwright`) | Automated accessibility checks in CI |
| **Vitest** | Unit tests (calc engine, parsers, formatters) |
| **Playwright** | E2E tests of critical flows in BG and EN |
| **k6** | Load tests for imports and recalculation |
| **Supabase advisors / pg_stat_statements** | Query performance and RLS policy checks |

## 9. Business & operations

| Tool | What for |
|---|---|
| **Stripe Billing + Stripe Tax** 💶 | Subscriptions, EU VAT, invoices, customer portal |
| **HubSpot (free CRM)** or our own admin CRM | *Our own* sales pipeline for partners and banks (separate from the product CRM) |
| **Termly / iubenda** 💶 | Cookie consent, privacy policy and terms in BG/EN, to be reviewed by a Bulgarian lawyer |
| **Vanta / Drata** 💶 | SOC 2 / ISO 27001 readiness when banks start asking (Phase 4) |
| **GitHub** + **GitHub Actions** | Code, CI/CD |
| **Linear** or GitHub Projects | Backlog that mirrors the roadmap phases |

## 10. Minimum set to start Phase 0–1

> Next.js · TypeScript · Tailwind · shadcn/ui · Recharts · ECharts · TanStack Table · React Hook Form + Zod · decimal.js · date-fns · next-intl · Supabase (DB, Auth, Storage, EU) · Drizzle · Trigger.dev · Papa Parse + iconv-lite + SheetJS + fast-xml-parser · Claude API · Playwright (PDF + E2E) · qrcode · Vitest · Storybook · Sentry · PostHog EU · Stripe · Resend · Figma
