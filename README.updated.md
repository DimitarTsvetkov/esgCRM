# ESG CRM for SMEs: build plan

Working name: **ESG CRM**. The product's report output is called the **"ESG Passport" / „ESG паспорт"**.

This folder holds the full plan for building a bilingual (Bulgarian and English) B2B SaaS platform. The platform turns an SME's financial and operational data into a VSME-aligned ESG report and a verifiable ESG Passport. It also gives accounting firms, banks and corporate buyers a CRM to manage the SMEs they work with.

The plan is designed to be **built with Claude Code**. The `.claude/skills` folder holds domain knowledge and coding conventions, and `.claude/agents` holds specialised sub-agents. `CLAUDE.md` holds the rules every session follows.

## Run it locally

The app runs on your Mac with a local copy of Supabase (database, sign-in and file storage) in Docker. Nothing is sent to the cloud. You need about 5 GB of free disk space for the Docker images.

### 1. Install the tools (once)

| Tool                | How to install                                                                   | Check         |
| ------------------- | -------------------------------------------------------------------------------- | ------------- |
| Node.js 22 or newer | [nodejs.org](https://nodejs.org) (LTS), or `brew install node`                   | `node -v`     |
| pnpm 10             | `corepack enable` (comes with Node)                                              | `pnpm -v`     |
| Docker Desktop      | [docker.com](https://www.docker.com/products/docker-desktop/), then open it once | `docker info` |

Google Chrome is optional. It is only needed to make the ESG Passport PDF.

### 2. Install the project (once)

```bash
cd ~/Documents/"ESG CRM"
pnpm install
```

### 3. Start the database

Open Docker Desktop first, then:

```bash
pnpm db:start      # first time: downloads the Supabase images, takes a few minutes
pnpm db:migrate    # creates all tables (safe to run again; it only adds what is missing)
pnpm db:seed       # optional: fictional demo companies and users
```

`pnpm db:start` ends by printing the local addresses and keys. You can see them again any time with `pnpm dlx supabase@2 status`.

### 4. Set the app's settings (once)

```bash
cp apps/web/.env.example apps/web/.env.local
```

Open `apps/web/.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the **anon key** (also called _Publishable key_) from `supabase status`.
- `SUPABASE_SERVICE_ROLE_KEY`: the **service_role key** (also called _Secret key_). Needed for billing pages.
- `CHROMIUM_PATH=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` if you want passport PDFs.

Leave `FEATURE_PARTNER_WORKSPACES` empty: the app then works for SMEs alone, without the bank, buyer and partner features (CRM, data requests, request inbox). Set it to `on` to try those; the demo bank and partner users need it.

Leave the Claude and Stripe keys empty. Without a Claude key, payments that the built-in rules can't sort wait in the review queue. Without Stripe, the 14-day trial works but nobody can pay.

### 5. Start the app

```bash
pnpm dev
```

Open <http://localhost:3000>. The app opens in Bulgarian; switch to English at the top right.

- **New account:** click _Създаване на профил_ (_Create account_). No email confirmation is needed locally.
- **Demo data** (after `pnpm db:seed`): sign in as `ivana.petrova@example.com` with password `Demo-Password-2026`. All demo users in `packages/db/seed/data.ts` use the same password.

### Useful local pages

| Address                                | What it is                                            |
| -------------------------------------- | ----------------------------------------------------- |
| <http://localhost:3000>                | The app                                               |
| <http://localhost:3000/bg/methodology> | Public ESG score methodology                          |
| <http://127.0.0.1:54323>               | Supabase Studio: browse the database tables           |
| <http://127.0.0.1:54324>               | Mailpit: emails the app "sends" locally (magic links) |

### Our own team (staff console)

The staff console at <http://localhost:3000/bg/staff> is for our own team only. Customers get
"not found". Give the first platform owner a role from the command line (the person must have
signed up first); after that, platform owners manage staff on the "Platform team" page:

```bash
pnpm staff:role you@example.com platform_owner   # or platform_admin, support_agent, data_steward, support_readonly
pnpm staff:role you@example.com --remove
```

Staff never see a company's data by default. Support asks the company for access with a reason;
an owner or admin allows it for 15, 30 or 60 minutes (read-only). Emergency access needs a second
platform owner or admin, lasts 24 hours, and the company's owners are told.

### Stop, restart, start over

```bash
# Stop the app: Ctrl+C in its terminal
pnpm db:stop                     # stops the database; your data is kept
pnpm db:start && pnpm dev        # next time

# Start over with an empty database (deletes all local data):
pnpm dlx supabase@2 db reset && pnpm db:migrate && pnpm db:seed
```

### Checks before a change

```bash
pnpm lint && pnpm typecheck && pnpm format:check
pnpm i18n:check      # Bulgarian and English texts match
pnpm db:check        # database changes never break existing data
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test
pnpm storybook       # UI components at http://localhost:6006
```

The database tests create and delete their own temporary databases, so pointing them at the local Supabase is safe. Without `TEST_DATABASE_URL` they are skipped.

### If something goes wrong

| Problem                                           | Fix                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Cannot connect to the Docker daemon`             | Open Docker Desktop and wait until it says it is running.                                           |
| `port 54322 is already allocated`                 | Another Supabase project is running. Stop it with `pnpm dlx supabase@2 stop --all`.                 |
| `port 3000 is in use`                             | Run `pnpm --filter @esg/web dev -p 3001` and open <http://localhost:3001>.                          |
| You can't sign in, or pages show an API key error | The anon key in `.env.local` doesn't match `supabase status`. Copy it again and restart `pnpm dev`. |
| A page fails with "relation does not exist"       | Run `pnpm db:migrate`.                                                                              |
| Passport PDF fails                                | Set `CHROMIUM_PATH` (step 4) and restart `pnpm dev`.                                                |

More detail: [packages/db/MIGRATIONS.md](packages/db/MIGRATIONS.md) for database changes, [TODO.md](TODO.md) for what is not done yet.

## How to read this

| # | Document | What it answers |
|---|----------|-----------------|
| 00 | [Master plan & roadmap](docs/plan/00-master-plan.md) | Vision, personas, phases, milestones, and which agent and skill drives each step |
| 01 | [ESG domain primer](docs/plan/01-esg-domain-primer.md) | VSME, CSRD after Omnibus, GHG Protocol, EU Taxonomy, EUDR, and what SMEs are actually asked for |
| 02 | [Product modules & CRM spec](docs/plan/02-product-modules-crm.md) | Every module, its user stories and its acceptance criteria |
| 03 | [Architecture & tech stack](docs/plan/03-architecture-tech-stack.md) | Stack choices, services, multi-tenancy, the calculation pipeline |
| 04 | [Data model](docs/plan/04-data-model.md) | Core entities and tables, audit trail, factor versioning |
| 05 | [Design system & dashboards](docs/plan/05-design-system-dashboards.md) | Visual language, each dashboard screen, which chart for which metric |
| 06 | [Tools & services list](docs/plan/06-tools-and-services.md) | **All the libraries and services needed** for charts, measuring, PDF, maps, analytics and more |
| 07 | [i18n: Bulgarian & English](docs/plan/07-i18n-bg-en.md) | Localisation rules and the BG/EN ESG glossary |
| 08 | [Security, compliance & quality](docs/plan/08-security-compliance-quality.md) | GDPR, PSD2, claim wording, testing, accessibility |
| 09 | [AI-assisted build workflow](docs/plan/09-ai-build-workflow.md) | How to run the build with skills and agents, plus the AI features inside the product |
| 10 | [User roles & permissions](docs/plan/10-roles-permissions.md) | Organisation roles (owner, admin, approver, operator, contributor, viewer), our platform staff, partner/bank/buyer access, permission matrix |
| 11 | [EU & Bulgarian legal baseline](docs/plan/11-eu-legal-baseline.md) | Voluntary Standard (Reg. 2026/1560), CSRD after Omnibus, revised ESRS, consumer green-claims rules, Bulgarian transposition, and what they change for us |

## Skills (`.claude/skills/`)

| Skill | Use when |
|-------|----------|
| `esg-domain-knowledge` | Any feature that touches VSME datapoints, ESG terms or regulation |
| `emissions-calculation` | Writing or changing the GHG calculation engine or emission factors |
| `transaction-categorization` | AI categorisation of bank and ledger transactions |
| `data-ingestion` | CSV/Excel/bank-statement parsers, Open Banking, accounting exports |
| `esg-scoring` | The ESG score, data-completeness meter and benchmarks |
| `esg-dashboard-charts` | Any chart, KPI tile or dashboard |
| `ui-design-system` | Any UI component, page layout or styling |
| `report-certificate-pdf` | ESG Passport PDF, QR verification, report export |
| `i18n-bg-en` | Any user-facing text, number, date or unit |
| `crm-module-patterns` | Accounts, contacts, pipelines, tasks, partner portal, data requests |
| `testing-quality` | Writing tests, golden datasets, accessibility and visual checks |

## Agents (`.claude/agents/`)

| Agent | Role |
|-------|------|
| `product-architect` | Turns a roadmap item into a technical spec and ADRs. Plans, doesn't code. |
| `esg-domain-expert` | Checks features against VSME, GHG Protocol and the claim-wording rules |
| `backend-engineer` | API, database, jobs, ingestion, calculation engine |
| `frontend-engineer` | Pages, components, forms, state |
| `dataviz-designer` | Dashboards and charts that follow the chart rules |
| `emissions-auditor` | Read-only check of calculation correctness against golden datasets |
| `i18n-reviewer` | Read-only check of BG/EN completeness, terminology and formatting |
| `security-reviewer` | Read-only check of tenancy isolation, auth, secrets and GDPR |
| `qa-engineer` | Writes and runs unit, integration, E2E and accessibility tests |

## Quick start with Claude Code

1. Open this folder in VS Code with Claude Code.
2. Ask: *"Read docs/plan/00-master-plan.md and start Phase 0, step 0.1"*.
3. Claude loads the relevant skills on its own. To call an agent by name, say e.g. *"use the product-architect agent to spec the data-ingestion module"*.
4. After each feature, run the review agents (`esg-domain-expert`, `emissions-auditor`, `i18n-reviewer`, `security-reviewer`) before you merge.

> Regulatory facts in this plan reflect public information as of December 2026. Each one marked **[verify]** must be checked against the official source before it ships in the product.

## Launch readiness (step 2.11)

- **Legal texts** (drafts, waiting for a lawyer): `/bg/legal/terms`, `/bg/legal/privacy`,
  `/bg/legal/dpa`, `/bg/legal/subprocessors` (also `/en/...`). Text lives in
  `apps/web/src/content/legal/bg.ts` and `en.ts`; versions in `packages/auth/src/legal.ts`.
  The operator's details come from `SELLER_NAME`, `SELLER_EIK`, `SELLER_ADDRESS` and
  `LEGAL_CONTACT_EMAIL`. Sign-up asks for the terms and privacy notice; creating a company asks the
  owner for the data processing agreement. When you raise a version, everyone is asked again once.
- **Feedback**: "Обратна връзка" in the app menu; our team reads it in the staff console under
  "Обратна връзка" and marks each message as reviewed.
- **Health check**: `GET /api/health` answers `{"status":"ok"}` when the database is reachable
  (503 otherwise). Point an uptime monitor at it.
- **Launch check**: before going live, pull the production settings into a file and run
  `pnpm launch:check --env-file /full/path/.env.production.local`. It lists what is missing
  (live keys, real domain, seller details, reviewed legal texts...) without printing any value.
- **Score method v3**: missing data counts as zero points, so a company with little data gets a
  low score. The score page also shows the score over answered questions only.
- Launch documents: `docs/launch/accountant-check.md`, `pilot-plan.md`, `legal-review.md`.

## Launch fixes (step 2.12)

- **PDFs on Vercel**: there is no Chromium on Vercel, so the app uses the packed Chromium from
  `@sparticuz/chromium` (matched to Playwright's Chromium 153) when it runs on Vercel or AWS Lambda.
  Elsewhere set `CHROMIUM_PATH`, or `PDF_CHROMIUM=serverless` to use the packed one. The PDF routes
  allow 60 seconds, because the first PDF on a fresh server unpacks Chromium (about 65 MB).
- **VIES**: before a reverse-charge invoice to an EU company, the buyer's VAT number is checked in
  the EU VIES service; the invoice shows the check date and consultation number. An invalid number
  stops the invoice; if VIES is down, Stripe retries the event later.
- **Credit notes** show the number and date of the invoice they correct.
- Sign-in and sign-up forms keep what you typed after an error (never the password).
