# 03: Architecture & tech stack

## 1. Principles

1. **Boring, managed and EU-hosted.** Keep data residency in the EU (Frankfurt), and don't run servers we don't need.
2. **Keep the deterministic core separate from the AI edge.** `packages/calc` is pure functions. AI lives in `packages/ai` behind a typed interface with structured outputs.
3. **One language end-to-end.** TypeScript everywhere, with shared Zod schemas between client, server, jobs and PDF.
4. **Events in, timeline out.** Domain events (`transaction.imported`, `report.issued`...) feed the CRM activity timeline, notifications, webhooks and analytics.

## 2. Stack

| Layer | Choice | Why | Alternatives |
|---|---|---|---|
| Web framework | **Next.js (App Router), React, TypeScript strict** | Server components, routing, i18n routing, huge ecosystem, Claude knows it well | Remix, SvelteKit |
| Styling / UI kit | **Tailwind CSS + shadcn/ui (Radix primitives)** | Accessible, themeable, you own the code | Mantine, Chakra |
| Charts (standard) | **Recharts via shadcn/ui charts** | Consistent with the UI kit, simple API | Tremor, Visx |
| Charts (advanced) | **Apache ECharts** (`echarts-for-react`) | Sankey, gauge, treemap, heatmap, large datasets, SVG renderer for PDF | Nivo, D3 |
| Tables | **TanStack Table** + virtualisation (`@tanstack/react-virtual`) | Server-side pagination, sorting, column visibility | AG Grid (paid features) |
| Forms | **React Hook Form + Zod** | Typed validation shared with the server | Conform |
| Data fetching | Server Actions + **TanStack Query** for client caching | | tRPC |
| Database | **PostgreSQL (Supabase, EU region)** | RLS for multi-tenancy, JSONB, `numeric`, full-text search | Neon + separate auth |
| ORM / migrations | **Drizzle ORM** + drizzle-kit | SQL-first, typed, RLS-friendly | Prisma |
| Auth | **Supabase Auth** (email, magic link, Google, Microsoft; SSO/SAML for banks later) | Integrated with RLS (`auth.uid()`) | Clerk, Auth.js |
| File storage | **Supabase Storage** (private buckets, signed URLs) | Evidence, statements, PDFs | S3 / Cloudflare R2 |
| Background jobs | **Trigger.dev** (or Inngest) | Imports, AI categorisation batches, recalculation, PDF rendering, reminders, retries, observability | BullMQ + Redis |
| AI | **Anthropic Claude API** (`@anthropic-ai/sdk`) | Categorisation with structured outputs, bill OCR (vision), narrative drafting (BG/EN) | — |
| PDF | **Playwright (headless Chromium)** rendering a dedicated React print route | Same components and charts as the web app, perfect Cyrillic support | `@react-pdf/renderer` (no HTML/CSS reuse) |
| QR | `qrcode` npm | Verification code on the passport | — |
| i18n | **next-intl** | App Router support, ICU messages, locale routing `/bg`, `/en` | i18next |
| Email | **Resend + React Email** | Typed templates, BG/EN | Postmark |
| Payments | **Stripe Billing + Stripe Tax** | EUR, VAT, invoices, customer portal | Paddle (merchant of record) |
| Open Banking (Phase 3) | **Licensed AIS aggregator**, e.g. Salt Edge, Tink, Enable Banking, Yapily, GoCardless Bank Account Data **[verify BG bank coverage and whether each takes new customers]** | Avoids needing our own AISP licence | — |
| Hosting | **Vercel (EU region)** for the web app; Supabase EU; Trigger.dev cloud | Simplest path | Hetzner + Coolify (cheaper, more ops) |
| Monitoring | **Sentry** (errors + performance), **PostHog EU** (product analytics, feature flags, session replay with masking), **Better Stack** (uptime + logs) | | Grafana stack |
| CI/CD | GitHub Actions: lint, typecheck, unit, golden calc tests, E2E (Playwright), preview deploys | | |

## 3. High-level architecture

```
                ┌──────────────── Browser (BG/EN) ────────────────┐
                │ Next.js app: SME app · CRM · Partner · Admin    │
                │ Public: landing, ESG check, /v/{code} verify    │
                └───────────────▲─────────────────────────────────┘
                                │ Server Actions / Route Handlers
┌───────────────────────────────┴──────────────────────────────────────┐
│ Next.js server (Vercel EU)                                           │
│  • auth/session (Supabase)   • tenant-scoped DB client (RLS)         │
│  • domain services: orgs, ingest, review, calc, score, reports, CRM  │
│  • emits domain events → outbox table                                │
└───────┬───────────────────────┬───────────────────────┬──────────────┘
        │                       │                       │
┌───────▼────────┐   ┌──────────▼─────────┐   ┌─────────▼──────────┐
│ Postgres (EU)  │   │ Trigger.dev jobs   │   │ Supabase Storage   │
│ RLS, numeric,  │◄──┤ • parse imports    │──►│ statements, bills, │
│ outbox, audit  │   │ • AI categorise    │   │ evidence, PDFs     │
└────────────────┘   │ • recalc + score   │   └────────────────────┘
                     │ • render PDF       │
                     │ • reminders/emails │──► Resend
                     │ • bank sync (AIS)  │──► Open Banking aggregator
                     └─────────┬──────────┘
                               └──► Anthropic Claude API (categorise, OCR, draft)
```

## 4. The calculation pipeline

```
raw_transaction ─► normalise (currency→EUR, sign, date, counterparty clean-up)
               ─► exclude (salaries, taxes, transfers, loans) by rule
               ─► categorise: org rules → global rules → Claude (batch) → review queue
               ─► enrich: quantity (user / OCR / price-derived)
               ─► calculate: factor lookup(category, country, year, unit) × quantity|spend
               ─► emission_line (kg CO2e, scope, s3_category, method, quality, factor_version)
               ─► aggregate (materialised views by org/period/site/scope/category)
               ─► score + completeness
               ─► report snapshot (immutable JSON + PDF + hash)
```

- **Factor lookup order:** supplier-specific → activity factor for the country → activity factor EU/UK default → spend-based EEIO for the country/sector → spend-based EU average. The engine records which rule matched.
- **Units:** a typed unit system (`kWh`, `MWh`, `L`, `m3`, `km`, `kg`, `t`, `EUR`) with explicit conversions. A mismatched unit is a compile-time or runtime error, never a silent coercion.
- **Price-year adjustment:** EEIO factors are deflated to the factor base year using the Eurostat HICP index.

## 5. AI usage in the product (see `transaction-categorization` skill)

| Use | Model | Pattern |
|---|---|---|
| Transaction categorisation | `claude-opus-5-5` by default (measure `claude-haiku-5-5` on the eval set as a cost option, which is a business decision) | Message Batches API (50% cost) for bulk imports; structured outputs (JSON schema) with a closed category enum; prompt caching of the taxonomy and few-shot examples |
| Utility-bill extraction | `claude-opus-5-5` (vision / PDF input) | Structured output: supplier, period, kWh, m³, amount, then human confirmation |
| Column mapping for unknown bank files | `claude-opus-5-5` | Given header + 5 sample rows → mapping JSON, then the user confirms |
| Narrative drafting (VSME B2, C1) | `claude-opus-5-5` | Draft only. The user edits and approves. Labelled "AI draft" until approved. |
| In-app assistant ("explain my score") | `claude-opus-5-5` | Read-only tools over the org's computed data. Never computes new numbers. |

- Handle the `refusal` stop reason, and enable server-side fallbacks. Use adaptive thinking with explicit `effort` (low for categorisation, higher for drafting). Write logs without PII.
- Data processing: Anthropic as a sub-processor in the DPA. Send minimal fields: description, counterparty name, amount band, MCC if present. No IBANs or personal names where avoidable.

## 6. Multi-tenancy & access

- `organizations` is the tenant. All tenant tables carry `organization_id`, and an RLS policy checks membership through `auth.uid()`.
- Partner and requester access goes through `access_grants` (grantor org, grantee org, scope, expires_at). RLS policies include grants.
- Service-role keys are used only in jobs, never in the browser. Jobs set `organization_id` explicitly and are tested for cross-tenant leaks.

## 7. Environments

`local` (Supabase CLI + Docker) → `preview` (per-PR, seeded with fictional data) → `staging` → `production`. Never use real client data outside production. Anonymised samples need written consent.
