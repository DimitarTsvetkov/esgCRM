# CLAUDE.md: project rules for ESG CRM

You are building a bilingual (BG/EN) B2B SaaS platform for SMEs. It turns financial and operational data into a VSME-aligned ESG report and a verifiable "ESG Passport" PDF, and it includes a CRM for the accounting firms, banks and buyers who work with those SMEs. The full plan is in `docs/plan/`. Read `docs/plan/00-master-plan.md` before you start a new phase.

## Non-negotiable rules

1. **Numbers are deterministic. The AI only classifies.** An LLM may categorise a transaction or draft narrative text. It must never compute an emission figure, a score or a total. All calculations live in the typed calculation engine (`packages/calc`) and are covered by golden-dataset tests.
2. **Every number is traceable.** Each calculated value stores: its input record(s), the emission factor ID and version, the factor source and year, the method (spend-based, activity-based, supplier-specific), the calculation version and a timestamp. If you can't trace it, don't show it.
3. **Use decimal arithmetic for money and emissions.** Use Postgres `numeric` and `decimal.js` in TypeScript. Never use JS `number` for stored or summed values.
4. **Isolate tenants.** Every table with tenant data has `organization_id` and Postgres Row-Level Security (RLS). Each query goes through the tenant-scoped client. Partner (accountant) access is an explicit grant, never implied.
5. **Every visible string goes through i18n.** No hard-coded BG or EN text in components. Add keys to both `messages/bg.json` and `messages/en.json` in the same change. Bulgarian is the default locale.
6. **Format by locale.** Use `Intl.NumberFormat` and `Intl.DateTimeFormat` for numbers, dates, currency (EUR, plus historic BGN at the fixed rate 1.95583) and units, via the helpers in `packages/i18n`.
7. **Word claims carefully.** The ESG Passport is a *self-declared, VSME-aligned report*. Don't call it "certified", "verified", "carbon neutral" or "climate positive" unless a named third-party assurer has signed it off in the system. See `docs/plan/08-security-compliance-quality.md`.
8. **Charts follow the chart rules.** Load the `esg-dashboard-charts` skill before writing any chart. No dual axes, a fixed categorical order, status colours reserved for status, a table view for every chart.
9. **Keep personal and bank data minimal.** Store transaction description, amount, date, counterparty and category. Don't store full IBANs of counterparties beyond what categorisation needs. Encrypt Open Banking tokens at rest.
10. **Don't copy competitor wording.** Product copy is written fresh for us in plain BG and EN.
11. **Never break existing data.** Migrations are append-only (never edit a locked one), and schema changes follow expand-and-contract: add, copy, switch, and only later remove. Drops, renames, type changes and new required columns need a reviewed `-- destructive-ok: <reason>`. See `packages/db/MIGRATIONS.md`.
12. **SMEs first; partners stay optional.** Every SME flow (data in, footprint, questionnaire, score, passport, sharing) must work with no bank, buyer or partner on the platform. Bank, buyer and accountant features stay behind `FEATURE_PARTNER_WORKSPACES` (off by default; `apps/web/src/lib/features.ts`) until that decision changes. See `docs/plan/00-master-plan.md` §5.0.

## Stack (see `docs/plan/03-architecture-tech-stack.md`)

Next.js (App Router) + TypeScript (strict) · Tailwind CSS + shadcn/ui · Recharts (shadcn charts) + Apache ECharts for advanced charts · Supabase Postgres (EU region) with RLS + Drizzle ORM · Supabase Auth · Trigger.dev (or Inngest) for background jobs · next-intl · Playwright for PDF rendering · Anthropic Claude API for categorisation and drafting · Stripe Billing · Sentry · PostHog (EU).

## Monorepo layout (target)

```
apps/web            Next.js app (dashboard, CRM, partner portal, public verify page)
packages/calc       Emission & scoring engine (pure TS, no I/O)
packages/factors    Emission factor datasets + loaders + versioning
packages/ingest     Parsers: CSV/XLSX/MT940/CAMT.053, accounting exports, Open Banking
packages/ai         Categorisation + narrative drafting (Claude API)
packages/ui         Design system components & chart wrappers
packages/i18n       Messages, formatters, glossary
packages/db         Drizzle schema, migrations, RLS policies
packages/pdf        ESG Passport templates + render service
```

## Workflow

- Plan first. For any non-trivial feature, have `product-architect` write a short spec in `docs/specs/` before you code.
- After you implement, run the read-only reviewers that apply: `emissions-auditor` (calc changes), `esg-domain-expert` (ESG logic or copy), `i18n-reviewer` (UI text), `security-reviewer` (data access, auth, integrations).
- Tests are required. Calc changes need golden-dataset tests. UI changes need a Storybook story, plus a Playwright test for critical flows.
- Commit small, using conventional commits (`feat(calc): ...`).

## Commands (fill in once scaffolded)

```
pnpm dev | pnpm test | pnpm test:e2e | pnpm lint | pnpm typecheck | pnpm db:migrate | pnpm storybook
```
