# 00: Master plan & roadmap

## 1. Vision

> Any SME in Bulgaria, and later across CEE, can produce a credible, bank- and buyer-ready ESG report in an afternoon, without a consultant and without Excel.

The platform rests on three pillars:

1. **Automation.** Bank and ledger data is categorised by AI, and emissions are calculated deterministically against official factors.
2. **Credibility.** Every number traces back to its source. The report follows the EU VSME structure and carries a QR code that links to a public verification page.
3. **Relationships (the CRM).** Accountants, banks and corporate buyers manage many SMEs in one place. They send data requests, track status and receive reports.

> **Decision 2026-12-13: SME-first launch.** The product launches for SMEs alone. Pillars 1 and 2 are the launch; pillar 3 (the CRM for accountants, banks and buyers) is built but switched off (`FEATURE_PARTNER_WORKSPACES`, off by default) until we know how and when those customers come on board. At launch, an SME shares its ESG Passport itself: PDF, public check page `/v/{code}` and share links (step 2.5). The recipient doesn't need an account. See §5.0 for the launch order.

## 2. Why now

- Large companies and banks have to report on their value chain and financed emissions. In practice they push questionnaires down to their SME suppliers and borrowers.
- After the 2026 Omnibus simplification, the EU directs these requests towards the **VSME** standard as the common format for smaller companies (the "value-chain cap") **[verify final text]**. So a VSME-native tool is exactly what SMEs need to answer them.
- Banks offer better terms on green loans when ESG data is available.
- SMEs have no budget for consultants. They need something self-service at €30–€150 a month.

## 3. Personas

| Persona | Who | Main job to be done | Key screens |
|---|---|---|---|
| **SME Owner / Manager** (primary) | Owner or finance lead of a company with 5–250 people, in logistics, manufacturing, IT, trade or food | "My bank or client asked for an ESG or carbon report. Get me one fast and cheap." | Onboarding wizard, Dashboard, Data inbox, Questionnaire, Report |
| **SME Contributor** | Office manager, HR or fleet manager | Upload utility bills, fill in headcount and safety data | Tasks, Upload, Questionnaire sections |
| **Accounting firm partner** (B2B2B channel) | A Bulgarian accounting office („счетоводна кантора") with 20–300 client companies | Offer ESG reporting as a new service and manage all clients from one portfolio | Partner portal, Client pipeline, Bulk import, White-label report |
| **Bank / leasing officer** | Credit or ESG analyst | Collect standardised ESG data from borrowers and score them | Requests, Portfolio dashboard, Borrower scorecard |
| **Corporate buyer** | Procurement or sustainability manager at a large customer | Collect supplier data for its own Scope 3 or CSRD reporting | Supplier requests, Supplier list with status, Export |
| **Assurer / consultant** (later) | Auditor or ESG consultant | Review evidence and sign off a report | Read-only review workspace, Comments, Sign-off |
| **Platform admin** (internal) | Our team | Manage tenants, factor datasets, billing and support | Admin console |

Who can do what (organisation roles including operator, our platform staff, partner/bank/buyer access): see [10: User roles & permissions](10-roles-permissions.md). The EU and Bulgarian legal baseline the product rests on: see [11: EU & Bulgarian legal baseline](11-eu-legal-baseline.md).

## 4. Product scope at a glance

```
DATA IN ──────────────► PROCESSING ─────────────► INSIGHT ─────────────► OUTPUT
• Bank CSV/XLSX/MT940     • AI transaction          • Dashboard (KPIs,      • ESG Passport PDF
• CAMT.053                  categorisation            charts, trends)         (BG/EN, QR verify)
• Open Banking (AIS)      • Unit & currency          • ESG score + data     • VSME report
• Accounting exports        normalisation              completeness            (Basic / Comprehensive)
• Utility bills (OCR)     • Emission engine          • Benchmarks by        • Excel / CSV / JSON export
• Questionnaires            (Scope 1/2/3)              NACE sector          • Bank / buyer share link
• Supplier requests       • Scoring engine           • Reduction targets    • API (later)
                          • Evidence linking           & action plan
                 ▲
                 └── CRM: accounts · contacts · data requests · pipeline · tasks · activity · partner portal
```

## 5. Roadmap: phases & milestones

Effort estimates assume one full-stack developer working with Claude Code, with a part-time ESG advisor reviewing. Adjust to your team.

### 5.0 Launch order (decision 2026-12-13: SME-first, no banks needed)

The step numbers below stay as they were, so earlier references still work. This is the order we build in now. Nothing in A or B needs a bank, buyer or partner on the platform.

| Order | Step | What it gives the SME |
|---|---|---|
| **A. SME launch** | | |
| A1 | 2.5 Share links (SME-owned) | Send the passport to a bank or client by link: expiry date, who it's for, view count, revoke. The viewer needs no account. |
| A2 | 2.6 Full VSME Basic report (PDF + XLSX), Passport v2 with E/S/G sections | The complete document the EU standard describes, not only the carbon part |
| A3 | 2.7 Reduction targets + action plan | "What to do next", with estimated savings |
| A4 | 2.8 Notifications + emails (Resend), SME-only | Trial and data reminders, "your link was viewed", passport expiry |
| A5 | 2.9 Approver role | A second person signs off before a report is issued |
| A6 | 2.10 Platform staff roles | Our own support and admin access, with consent and audit |
| A7 | **2.11 Launch readiness (new)** | Score methodology review (a company with little data must not get a top score), terms + privacy + DPA texts, live Claude and Stripe keys, real BG bank templates, accountant check of invoices, pilot with 5 SMEs |
| **B. SME automation** (after launch) | | |
| B1 | 3.4 Open Banking (licensed AIS aggregator) | No more statement uploads |
| B2 | 3.5 Accounting export importers | Data straight from Microinvest, Ajur, etc. |
| B3 | 3.6 Utility bill OCR | kWh and litres read from bills |
| B4 | 4.4 VSME Comprehensive Module, 4.3 benchmarks | For medium companies; compare with the sector |
| **C. Partners, banks and buyers** (when we know how to onboard them) | | |
| C1 | Switch on 2.3 CRM and 2.4 data requests (already built) | Banks, buyers and accountants ask SMEs for data inside the platform |
| C2 | 3.1–3.3, 3.7, 3.8 Partner (accountant) portal | Accountants serve many SME clients |
| C3 | 4.1, 4.2, 4.6, 4.9 Bank / buyer portfolio, custom questionnaires, API, SSO | Bank and buyer contracts |
| C4 | 4.5 Assurer workspace, 4.7 optional modules, 4.8 new markets | Scale |

**Built but switched off (`FEATURE_PARTNER_WORKSPACES`):** 2.3 CRM and 2.4 data requests. While off, nobody can create a bank, buyer or partner workspace, and their pages return 404. The SME doesn't see the request inbox. Turning it on needs no migration.

### Phase 0: Foundations (2–3 weeks)

| Step | Deliverable | Lead agent | Skills |
|---|---|---|---|
| 0.1 | Monorepo scaffold (pnpm + Turborepo), Next.js app, TS strict, lint, CI | `backend-engineer` | `testing-quality` |
| 0.2 | Supabase project (EU, Frankfurt), Drizzle schema v0, RLS on `organizations`/`memberships` | `backend-engineer` | `crm-module-patterns` |
| 0.3 | Auth (email + Google + magic link), org creation, invite members, roles | `backend-engineer` | `crm-module-patterns` |
| 0.4 | Design tokens, app shell, sidebar, theme (light/dark), Storybook | `frontend-engineer` | `ui-design-system` |
| 0.5 | i18n setup (next-intl, BG default, EN), formatters package, glossary file | `frontend-engineer` | `i18n-bg-en` |
| 0.6 | Emission factor package: Bulgarian national inventory + EEA grid + AIB residual mix (UK DESNZ only to fill gaps), versioned | `backend-engineer` | `emissions-calculation` |
| 0.7 | Golden dataset #1 (fictional logistics SME), CI runs calc tests | `qa-engineer` | `testing-quality`, `emissions-calculation` |

**Exit criteria:** a user can sign up in BG or EN, create an org and invite a colleague. RLS tests prove that org A can't read org B's data.

### Phase 1: MVP, the "Carbon Snapshot" (6–8 weeks)

Goal: from a bank statement upload to a Scope 1/2/3 dashboard and a basic ESG Passport PDF.

| Step | Deliverable | Lead agent | Skills |
|---|---|---|---|
| 1.1 | Onboarding wizard: company profile (EIK/ЕИК, NACE, size, sites, fleet, headcount, revenue) | `frontend-engineer` | `crm-module-patterns`, `i18n-bg-en` |
| 1.2 | Upload and parse bank CSV/XLSX (major BG banks) + CAMT.053 + generic column mapper | `backend-engineer` | `data-ingestion` |
| 1.3 | AI categorisation (Claude) with confidence, a review queue, user overrides and learned rules | `backend-engineer` | `transaction-categorization` |
| 1.4 | Calculation engine v1: spend-based Scope 3, plus activity-based Scope 1/2 when quantities are given | `backend-engineer` | `emissions-calculation` |
| 1.5 | Activity data entry: kWh from electricity bills, litres of fuel, m³ of gas, km travelled | `frontend-engineer` | `esg-domain-knowledge` |
| 1.6 | Dashboard v1: KPI tiles, scope donut, monthly stacked bars, top categories, data completeness | `dataviz-designer` | `esg-dashboard-charts`, `ui-design-system` |
| 1.7 | ESG Passport v1 PDF (BG/EN), QR code, public verify page `/v/{code}` | `backend-engineer` | `report-certificate-pdf` |
| 1.8 | Stripe billing: trial, Starter and Growth plans, EUR invoices | `backend-engineer` | — |
| 1.9 | Reviews: emissions audit, i18n, security, domain | all reviewers | — |
| 1.10 | Roles: `operator` role for the customer's staff, section assignment for contributors, audit log of role changes and grants ([10](10-roles-permissions.md)) | `backend-engineer` | `crm-module-patterns` |

**Exit criteria:** 5 pilot SMEs (logistics, an IT firm, a manufacturer, a retailer, a food producer) each generate a passport. The emissions-auditor's golden tests pass with ±0.5% tolerance.

### Phase 2: VSME report + the CRM core (6–8 weeks)

| Step | Deliverable | Lead agent | Skills |
|---|---|---|---|
| 2.1 | VSME Basic Module questionnaire (B1–B11) with save-as-you-go, evidence upload and help text | `frontend-engineer` | `esg-domain-knowledge` |
| 2.2 | ESG score v1 (E/S/G sub-scores) + data completeness meter + methodology page | `backend-engineer` | `esg-scoring` |
| 2.3 | CRM: accounts, contacts, activity timeline, tasks, notes, tags **(built; off at launch, see §5.0)** | `backend-engineer` + `frontend-engineer` | `crm-module-patterns` |
| 2.4 | **Data requests**: a bank or buyer sends a request → the SME gets an inbox item → shares the report **(built; off at launch, see §5.0)** | `backend-engineer` | `crm-module-patterns` |
| 2.5 | Share links with expiry, view tracking, revoke: created by the SME itself, the viewer needs no account (first step after the SME-first decision) | `backend-engineer` | `report-certificate-pdf` |
| 2.6 | Full VSME report export (PDF + XLSX), ESG Passport v2 with E/S/G sections | `backend-engineer` | `report-certificate-pdf` |
| 2.7 | Reduction targets + action plan (the "what to do next" list, estimated savings) | `frontend-engineer` | `esg-domain-knowledge`, `esg-dashboard-charts` |
| 2.8 | Notifications (in-app + email via Resend), BG/EN email templates | `backend-engineer` | `i18n-bg-en` |
| 2.9 | Roles: `approver` role, report issuing and export rights, billing owner checks ([10](10-roles-permissions.md)) | `backend-engineer` | `crm-module-patterns` |
| 2.10 | Platform staff roles for our own team (platform owner, platform admin, support agent, data steward, read-only support), consented time-limited impersonation, break-glass ([10](10-roles-permissions.md)) | `backend-engineer` | `crm-module-patterns` |
| 2.11 | Launch readiness: score methodology review, legal texts (terms, privacy, DPA), live keys, real bank templates, pilot with 5 SMEs (added 2026-12-13, see §5.0) | `backend-engineer` + reviewers | — |

### Phase 3: Partner portal & Open Banking (6 weeks)

| Step | Deliverable |
|---|---|
| 3.1 | Partner (accountant) workspace: client portfolio, onboarding pipeline (Kanban), bulk client import |
| 3.2 | Delegated access: the partner works inside a client's org with an audit trail |
| 3.3 | White-label: partner logo and colours on reports and emails |
| 3.4 | Open Banking connection via a licensed AIS aggregator (consent, 90/180-day renewal, auto-sync) |
| 3.5 | Accounting export importers (e.g. Microinvest, Ajur, Plus Minus, Business Navigator) **[verify formats with partners]** |
| 3.6 | Utility bill OCR (PDF → kWh, period, supplier) with Claude vision + human confirmation |
| 3.7 | Partner billing: wholesale seats, revenue share, partner-level invoices |
| 3.8 | Partner access grants UI, acting on behalf of a client with partner identity in the audit log ([10](10-roles-permissions.md)) |

### Phase 4: Banks, buyers & scale (8+ weeks)

| Step | Deliverable |
|---|---|
| 4.1 | Bank/buyer portfolio dashboard: borrowers or suppliers, scores, completeness, financed or Scope 3 emissions roll-up |
| 4.2 | Custom questionnaires (bank-specific add-ons mapped to VSME datapoints) |
| 4.3 | Benchmarks by NACE sector and size band (anonymised, k-anonymity ≥ 10) |
| 4.4 | VSME Comprehensive Module (C1–C9) |
| 4.5 | Assurer workspace: evidence review, comments, sign-off → signed limited-assurance statement in the report (no seal or badge, see [11](11-eu-legal-baseline.md)) |
| 4.6 | Public API + webhooks (report status, score) for banks |
| 4.7 | Optional modules: EU Taxonomy screening, EUDR supplier geodata (MapLibre), SBTi-style target pathways |
| 4.8 | New markets: RO, GR, HR locales + local grid factors |
| 4.9 | Bank and buyer requester access, SSO/SAML for banks ([10](10-roles-permissions.md)) |

## 6. Success metrics (product analytics in PostHog)

| Metric | MVP target |
|---|---|
| Time from sign-up to first dashboard | < 20 min (median) |
| Share of transactions auto-categorised with ≥ 0.85 confidence | ≥ 80% |
| User override rate on AI categories | < 10% |
| Signup → passport generated | ≥ 40% |
| Data completeness at report time | ≥ 75% average |
| Trial → paid | ≥ 15% |
| Partner-sourced share of new orgs (only once partner workspaces are switched on, §5.0 C) | ≥ 50% |

## 7. Pricing hypothesis (validate in pilots)

| Plan | For | Hypothesis |
|---|---|---|
| Free check | Lead magnet | Quick ESG self-check (10 questions), score teaser, no report |
| Starter | Micro companies (< 10 people) | ~€29/month billed yearly. 1 entity, carbon snapshot, ESG Passport |
| Growth | Small companies (10–50 people) | ~€79/month. VSME Basic, share links, 5 users, action plan |
| Pro | Medium companies (50–250 people) | ~€149/month. VSME Comprehensive, multi-site, Open Banking, API |
| Partner | Accounting firms | Per-client wholesale price + white-label |
| Bank / Buyer | Financial institutions, corporates | Annual contract, portfolio dashboard, custom questionnaires |

## 8. Top risks & mitigations

| Risk | Mitigation |
|---|---|
| Spend-based factors are inaccurate | Show the method per line. Nudge users towards activity data (kWh, litres). Score data quality. |
| AI misclassification | Confidence threshold, a review queue, learned per-org rules, an eval set of 2,000 labelled BG transactions |
| Regulation changes (Omnibus, VSME updates) | Datapoint catalogue lives in versioned config, not code. The `esg-domain-expert` runs a quarterly review. |
| Green-claim and greenwashing liability | Careful naming ("self-declared report"), methodology page, disclaimers, assurer sign-off before any "assured" statement; no seal or badge an SME could show consumers as a label (Directive 2024/825, see [11](11-eu-legal-baseline.md)) |
| Open Banking provider availability | Abstract the provider behind an interface. CSV upload stays the first-class path. |
| Bank format variety in BG | Template library + a generic column mapper + an AI-assisted mapper |
