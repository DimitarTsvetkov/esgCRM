# TODO

Open items that need a person, or that wait for a later step. Tick them off here.

## Sources and factor data

- [ ] **Save the inventory reports.** Download each year's Bulgaria National Inventory Document
      and keep it as `docs/sources/bg-nid-<year>.pdf`. Current: [NID April 2026](https://cdn.climatepolicyradar.org/navigator/BGR/2026/bulgaria-national-inventory-report-nir-2026_bc6fa7da85f72b38b323d71da319342f.pdf)
      → `docs/sources/bg-nid-2026.pdf`. Also save the AIB residual mix PDF (see `docs/sources/README.md`).
      Repeat every spring when `pnpm factors:due` lists `bg-nid`.
- [ ] Energy content per litre for LPG (no fossil LPG row in RED II Annex III): find an official EU/BG value.
- [ ] Confirm re-use terms for commercial use: IPCC, EEA, AIB, ExEA.

## Legal (see docs/plan/11-eu-legal-baseline.md)

- [x] Product name decided 2026-12-12: **ESG Passport / ESG паспорт**, no seal or badge.
- [ ] Lawyer review of report wording, verify page and terms of use under the Consumer Protection Act (Directive 2024/825).
- [ ] Check every VS datapoint code against the Annex I text of Delegated Regulation (EU) 2026/1560 before step 2.1.
- [ ] Watch the Bulgarian Omnibus I transposition (Accountancy Act, deadline 19 March 2027).

## Accounts and setup

- [ ] Google OAuth client for Google sign-in.
- [ ] Supabase project in the EU region.
- [ ] Git repository and GitHub (turns on CI and the monthly factor-update reminder).
- [ ] Delete the `_to_delete/` folder (old delivery archives).

## Company profile (step 1.1)

- [ ] Add the official Bulgarian NACE Rev. 2.1 labels (КИД-2025). The list currently shows English labels from Eurostat. Source to use: Eurostat "NACE_Rev2.1_Heading_All_Languages" table (has BG), or the NSI КИД-2025 publication. Put them in `packages/validation/data/nace21.json` as `bg`.

## Bank statement import (step 1.2)

- [ ] Get anonymised sample exports (CSV/XLSX and camt.053) from the main Bulgarian banks (e.g. UniCredit Bulbank, DSK, UBB, Postbank, Fibank, ProCredit) and add a global template plus a test fixture for each. Until then every file goes through the column mapper, and each company's confirmed mapping is remembered.
- [ ] Exchange rates: transactions in currencies other than EUR and BGN are stored without an EUR amount. Add ECB daily reference rates (booking date) before the calculation step 1.4.
- [ ] MT940 parser (listed for Phase 1 in the data-ingestion skill, not in master-plan step 1.2).
- [ ] Move parsing to background jobs (Trigger.dev) and keep the raw file in a private Supabase Storage bucket with a retention period and virus scan. Today files up to 20 MB are parsed straight away and not stored; only their SHA-256 hash is kept.

## AI categorisation (step 1.3)

- [ ] Dimitar: give the server access to Claude. On your own machine run `ant auth login` (Claude Console sign-in), or create an API key in the Claude Console and put it in `apps/web/.env.local` as `ANTHROPIC_API_KEY=`. Server only, never in the browser. Without it, payments the built-in rules can't place wait in the review queue.
- [ ] Build an evaluation set of at least 2,000 labelled, anonymised payments before any change to the prompt, the model or the threshold (0.85). Measure accuracy per category.
- [ ] Log "AI suggested X, person chose Y" (ai_feedback) to improve rules and the prompt.
- [ ] Use the Message Batches API for very large imports (half price, slower).
- [ ] Move background categorisation from Next.js `after()` to Trigger.dev jobs (same item as step 1.2).
- [ ] Check that the system prompt is long enough to be cached (minimum cacheable prefix) once the real key is in place; check `cache_read_input_tokens`.
- [ ] Review the 31 categories with an accountant (Bulgarian names especially).

## Calculation engine v1 (step 1.4)

- [ ] Before launch: decide on EXIOBASE. We use the open v3.8.2 (2019 data, CC BY-SA 4.0). Newer versions (3.9+, 2024 data) need a commercial licence from XIO Sustainability Analytics (exiobase-support@googlegroups.com).
- [ ] Hybrid estimates for fuel and energy paid without quantities: spend -> litres via the EU Weekly Oil Bulletin (energy.ec.europa.eu, needs that host allowed), spend -> kWh via Eurostat non-household electricity and gas prices (nrg_pc_205, nrg_pc_203). Until then these payments show as "needs quantity".
- [ ] Spend factors for raw materials and waste services: split into narrower categories (metals, plastics, paper, construction materials, landfill, recycling...) first.
- [ ] Accountant review of the VAT table (packages/factors/src/vat.ts), especially rent and flights.
- [ ] Each February: add the new Eurostat HICP year (packages/factors/src/hicp.ts, see UPDATING.md).
- [ ] Spending in purchaser prices vs EXIOBASE basic prices (trade and transport margins): document in the methodology page (step 2.2).

## Quantities (step 1.5)

- [ ] Kilometres travelled (business travel, own cars by km): needs per-km factors. EU sources do not publish simple ones; UK DESNZ (allowed only to fill gaps) would need assets.publishing.service.gov.uk allowed.
- [ ] LPG and CNG in litres / m³: find an official EU or Bulgarian energy content per litre (RED II Annex III gives MJ/kg only for LPG). Until then they are entered in kg.
- [ ] District heating (парно) kWh: needs a Bulgarian district-heat factor (source to find). Refrigerant refills: need refrigerant type + GWP table.
- [ ] Reading quantities from uploaded invoices (bill OCR) and fuel-card files (activity source "bill").
- [ ] One payment can carry one quantity. If fuel cards bundle diesel and petrol in one payment, allow a split later.

## Dashboard (step 1.6 follow-ups)
- [ ] Click a category bar or month to open the matching lines (drill-down to /footprint and /transactions).
- [ ] Small trend sparklines in the KPI tiles once a company has 3+ years of runs.
- [ ] Print / PDF-friendly mode of the dashboard (ties in with the ESG Passport, step 1.7).
- [ ] Sector benchmarks (kg CO₂e per employee / per €1M revenue by NACE) only with a citable EU or BG source.
- [ ] Intensity uses today's profile figures (headcount, revenue); store them per year when the yearly questionnaire exists.

## ESG Passport (step 1.7 follow-ups)
- [ ] Legal review of the passport disclaimer and the word "паспорт" with a Bulgarian lawyer (Dir. 2024/825, ЗЗП) before the first real customer issues one.
- [ ] Rate-limit the public check page /v/{code} (e.g. Upstash or Vercel firewall); it is noindex and logs only salted hashes today.
- [ ] Production PDF rendering: run Chromium in a Trigger.dev job (or a small render service) and store the PDF in Supabase Storage (reports.pdf_path). Today the PDF is printed on request from the snapshot.
- [ ] Set NEXT_PUBLIC_SITE_URL (QR codes and check links use it) and VERIFY_HASH_SALT in production.
- [ ] Phase 2 sections of the passport: ESG score band + E/S/G, policies and certifications, actions taken and planned (need the VSME questionnaire, step 2.1/2.2), energy mix and renewable %.
- [ ] Public, versioned methodology page linked from the check page ("how this was prepared").
- [ ] Share links with expiry and view counter (share_links table), partner white-label footer.
- [ ] Assurer sign-off flow ("Assured by" line) only when a third party actually assures a report.

## Billing (step 1.8)
- [ ] Stripe test-mode keys: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in .env.local, then `pnpm --filter @esg/billing billing:setup` (see packages/billing/README.md).
- [ ] SUPABASE_SERVICE_ROLE_KEY in .env.local (server only; used by the webhook and billing actions).
- [ ] Seller details for invoices: SELLER_NAME, SELLER_EIK, SELLER_VAT_NO, SELLER_ADDRESS. Invoices are not issued until these are set.
- [ ] Stripe dashboard: turn on Stripe Tax with a Bulgarian registration; turn off Stripe's own invoice emails (the legal invoice is the app's).
- [ ] Confirm the Stripe Tax product code txcd_10103001 (SaaS, business use).
- [ ] Accountant review of the invoice: wording of the VAT notes (reverse charge, outside scope, not VAT-registered), the "signature and stamp" line, EUR-only amounts after the euro changeover, tax event date = payment date.
- [ ] If the company already issues invoices from other software, set the next number once: `update invoice_series set next_number = <n>;` (one ten-digit series per seller).
- [ ] Credit notes (кредитни известия) for refunds: same number series, linked to the invoice. Not built yet.
- [ ] Invoice emails to the owner (with Resend, step 2.8) and a way to re-issue an invoice if the webhook failed for more than 3 days.
- [ ] Final prices (now: Starter €348/year, Growth €79/month or €790/year, without VAT) and whether Pro €149 comes later.
- [ ] Deleting an organisation must keep its invoices for 10 years (they stay; the link to the organisation is cleared).

## Reviews (step 1.9) — open notes, see docs/reviews/step-1.9-reviews.md
- [ ] Rate limiting on the public check page and on sign-in (with the production hosting).
- [ ] Script Content-Security-Policy with nonces in production.
- [ ] Run calculations in a background job with the service key, so made-up lines can't be saved from a browser.
- [ ] Electricity without a market-based factor: don't list it as "not counted" when its location-based figure is counted.
- [ ] Net refunds (money in) against purchases in the same category.
- [ ] Market-based Scope 2 with guarantees of origin and supplier factors (phase 2).

## Step 1.10 (roles) follow-ups
- [ ] Audit log: paging and CSV export past the latest 50 entries (team page shows only the last 50).
- [ ] Approver role and questionnaire sections arrive in Phase 2 (docs/plan/10); add them to the work_section enum then.
- [ ] Platform staff roles (support_agent etc.) and an audit log for staff access: Phase 2+ (plan steps 2.9, 2.10).
- [ ] Invite emails are still copied by hand (Resend, step 2.8); the audit log already records invitations.

## Step 2.1 (questionnaire) follow-ups
- [ ] Questionnaire answers go into the report in step 2.6 (full VS report PDF/XLSX, ESG Passport v2).
- [ ] Approve sections and lock answers (approver role, step 2.9); today answers are draft/complete only.
- [ ] Evidence is attached per section (B1–B11), not per datapoint; revisit if banks ask for per-field evidence.
- [ ] Companies whose financial year is not the calendar year: questionnaire and footprint both use calendar years.
- [ ] Work through docs/specs/open-questions.md "Step 2.1" items (Annex II flags, B9 rate basis, B6 wording) before step 2.4.
- [ ] Production: create the private "evidence" bucket via migration 0022 (done automatically) and check Storage size limits on the Supabase plan.

## ESG score (step 2.2)
- [ ] Save score snapshots (`scores` table in the data model) so the dashboard can show the trend over years.
- [ ] Rules marked "coming later": E5 sector intensity and S2 accident rate (need sector benchmarks), E6 target and E7 actions (need the action plan), G4 ESG owner and G5 whistleblowing channel (need new questions).
- [ ] Tune rule weights and points with an ESG expert; bump METHODOLOGY_VERSION on every change.

## CRM (step 2.3)
- [ ] Score and completeness on company cards: needs the company to share its data (data requests, step 2.4; share links, 2.5). `crm_accounts.linked_org_id` is set then.
- [ ] Bulk import of companies from CSV (preview, ЕИК checksum, dedupe by ЕИК) and bulk invitations (US-11.2).
- [ ] Bulk actions on the list (assign manager, change stage, add tag), saved filters, column chooser.
- [ ] Edit pipeline stages per workspace (stages are read-only now; default 6 stages from docs/plan/02).
- [ ] Domain events outbox + consumer for notifications (step 2.8). The timeline is written by database triggers for now.
- [ ] Global ⌘K search (accounts, contacts, reports, requests), Cyrillic/Latin transliteration.
- [ ] Billing for partner, bank and buyer workspaces (CRM is not plan-gated yet).
- [ ] Time-in-stage reporting.

## Data requests (step 2.4)
- [ ] Reminder emails (days 7 and 14 after sending, 3 days before the due date) and the job that marks overdue requests "expired": with the email work in step 2.8.
- [ ] Send one request to many companies at once (bulk send from the CRM list).
- [ ] Custom request templates (pick your own questions), not only "Carbon footprint and ESG score" and "VSME Basic Module".
- [ ] "VSME Basic Module" requests are answered with the ESG Passport for now; switch to the full VSME report once it exists (step 2.6).
- [ ] access_grants is not used yet: a bank sees a company's passport only through an answered request. Decide in step 2.5 (share links) whether grants replace or extend this.
- [ ] A company's own ESG score is high when few rules can be scored (e.g. 100/100 at 0% completeness, shown as "preliminary"). Review with the methodology before banks rely on it.

## SME-first launch (decision 2026-12-13)
- [ ] Banks, buyers and partners are off at launch (`FEATURE_PARTNER_WORKSPACES`, empty = off). Decide when and how to onboard them, then set it to `on` (no migration needed). Order in docs/plan/00-master-plan.md §5.0.
- [ ] Step 2.11 launch readiness: score methodology review, terms / privacy / DPA, live Claude + Stripe keys, real bank templates, 5-SME pilot.
- [ ] Demo seed still creates bank, buyer and partner workspaces; with the switch off, their users see only a notice. Keep for when the switch goes on.

## Share links (step 2.5)
- [ ] Email the link straight from the app (with step 2.8 emails); for now the company copies it.
- [ ] Tell the company by email when a link is opened for the first time (step 2.8).
- [ ] Share the full VSME report the same way once it exists (step 2.6); links show the ESG Passport now.
- [ ] Starter plan has no share links (pricing hypothesis). Revisit with pilot feedback; links made in the trial keep working after it.

## VSME Basic report and Passport v2 (step 2.6)

- [ ] Accountant or ESG adviser to read one issued VSME report (BG and EN) against Annex I of Delegated Regulation (EU) 2026/1560 before launch. [verify]
- [ ] Machine-readable export: switch the Excel datapoint list to the official EFRAG/Commission digital taxonomy (XBRL) once it is published. [verify]
- [ ] DOCX export of the VSME report (editable), planned "later" in docs/plan/06.
- [ ] Share links for the VSME report (today only passports can be shared by link).
- [ ] Data requests (partner switch on): answer "vsme_basic" requests with the VSME report instead of the passport.
- [ ] Passport "actions" section: waits for step 2.7 (targets and action plan).
- [ ] Score review still open: a passport prints no score band below 50 % questionnaire completeness; the methodology (100/100 at low completeness) needs a decision.
- [ ] Labels of old VSME reports come from the catalogue version named in the snapshot; never edit wording of a released catalogue version in a way that changes meaning.

## Step 2.7 – Targets and action plan (added 2026-12-13)
- [ ] [verify] Expert review of the action library's assumed savings shares (packages/calc/src/action-library.ts): green tariff 100% of grid electricity (market-based only), LED 10%, solar 30%, eco-driving 5%, EV/hybrid 30%, heat pump 50%, rail freight 20%, fewer flights 30%, waste separation 20%. They are app assumptions, labelled as rough estimates.
- [ ] [verify] Wording "4.2% a year, a common 1.5°C-aligned pace" against current SBTi guidance before any marketing use; the app never says "SBTi-validated".
- [ ] Green tariff: estimate is a market-based Scope 2 saving, but the target line is location-based. Consider a market-based target option.
- [ ] Due-date reminders for plan actions (step 2.8 notifications).
- [ ] Remote-work estimate once commuting (Scope 3 cat. 7) is in the footprint.
- [ ] Dashboard card for the plan (only the score tiles show it now).

## Step 2.8 – Notifications and emails (added 2026-12-13)
- [ ] Resend account: verify the sending domain, then set RESEND_API_KEY and EMAIL_FROM (launch, step 2.11). Until then no emails go out; invitation links are shown to copy.
- [ ] Set CRON_SECRET in hosting. vercel.json runs the reminder scan daily 05:00 UTC, the digest 06:00 UTC and instant emails every 15 min; Vercel Hobby only allows daily crons (Pro, or move to Trigger.dev as planned).
- [ ] Add Resend to the public sub-processor list and the privacy notice (docs/plan/08).
- [ ] Invitation emails use the inviter's language; consider asking for the invitee's language.
- [ ] Later events from M12 not built yet: import finished, review needed, consent expiring, partner access granted, data request due (partners are switched off).
- [ ] [verify] Bulgarian email tone reviewed by a native copywriter (formal "Вие" used in emails).

## Step 2.9: approver role and report sign-off (2026-12-13)
- [ ] Decide whether the approver may also answer data requests (docs/plan/10 says yes). Today only owners and admins can, in the database function respond_to_data_request. The partner features are switched off for launch anyway.
- [ ] Decide whether approvers may revoke an issued report. Today only owners and admins can.
- [ ] Optional: let a company use the approval step voluntarily without switching on "approval required".
- [ ] Approval reminders: a request pending for more than N days could remind the approvers (notification scan).

## Step 2.10: platform staff roles (2026-12-13)
- [ ] MFA for all platform staff (docs/plan/08): switch on Supabase MFA (TOTP) and require it (aal2) in the staff functions before launch.
- [ ] Decide who on our team is the first platform owner and run `pnpm staff:role <email> platform_owner` against production.
- [ ] Data steward tools: factor sets are still files in packages/factors (draft, review, publish by pull request). A console page can come later.
- [ ] Support agents "resend invitations, run retries": no background jobs exist yet (Trigger.dev is phase B), so not built.
- [ ] Notify the staff member when a customer allows or declines access (today they see it on the company page).
- [ ] Legal: mention support access and emergency access in the terms and the privacy notice.

## Step 2.11 launch readiness (needs Dimitar)

- [ ] Lawyer: review docs/launch/legal-review.md and the texts at /bg/legal/*; then set reviewed versions in packages/auth/src/legal.ts (drafts fail `pnpm launch:check`).
- [ ] Operator company details: SELLER_NAME, SELLER_EIK, SELLER_VAT_NO, SELLER_ADDRESS, LEGAL_CONTACT_EMAIL.
- [ ] Accountant: answer docs/launch/accountant-check.md using the three sample PDFs (tax event date, numbering, EUR only, VIES, ledger export format).
- [ ] Live keys: ANTHROPIC_API_KEY (with a monthly limit), Stripe sk_live_ + webhook secret, Resend key + verified domain, CRON_SECRET, VERIFY_HASH_SALT.
- [ ] Real bank templates: anonymised statement samples (CSV/XLSX/camt.053) from the pilot companies' banks.
- [ ] Choose 5 pilot SMEs (docs/launch/pilot-plan.md).
- [x] PDFs on the real host: packed @sparticuz/chromium on Vercel (step 2.12). Still try one real PDF after the first Vercel deploy. [verify]
- [ ] Uptime monitor on /api/health.
- [x] VIES check of EU VAT numbers, credit notes show the original invoice's date, sign-up form keeps typed values (step 2.12).
- [ ] Accountant: is waiting for VIES (up to 3 days of Stripe retries) fine with the 5-day issuing deadline?
