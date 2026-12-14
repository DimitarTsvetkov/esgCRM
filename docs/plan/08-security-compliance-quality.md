# 08: Security, compliance & quality

## 1. Data protection (GDPR)

- **Roles:** we are the *processor* for client data and the *controller* for account data. Publish a DPA in BG and EN.
- **Sub-processors:** Supabase (EU), Vercel (EU region), Trigger.dev, Anthropic, Resend, Stripe, PostHog EU, Sentry (EU region). Keep a public list.
- **Data minimisation:**
  - Bank transactions store only date, amount, currency, description, counterparty name and MCC.
  - Mask personal names in descriptions before sending to AI where feasible. Use a regex plus a list of BG first names.
  - Don't send IBANs or account numbers to AI.
- **Retention:**
  - Raw uploaded files are deleted after 90 days by default (configurable).
  - Transactions are kept for the subscription period + 12 months.
  - Issued reports are kept for 5 years, for verification.
- **Rights:** self-service export (JSON + XLSX) and org deletion with a 30-day grace period.
- **Cookies:** a consent banner. Analytics only after consent. Session replay masks all inputs.

## 2. Security controls

| Area | Control |
|---|---|
| Tenancy | Postgres RLS on every tenant table, automated cross-tenant tests in CI, the service role only in jobs |
| Auth | Supabase Auth, MFA (TOTP) for owners/admins and required for partner and bank users, SSO/SAML for banks later |
| Secrets | Environment variables in Vercel/Trigger.dev, never in the repo. Open Banking tokens encrypted with pgsodium / Supabase Vault. |
| Files | Private buckets, short-lived signed URLs, virus scan on upload (e.g. ClamAV job or a provider scan), MIME and size checks |
| Input | Zod validation on every server boundary. CSV formula-injection protection on exports (prefix `= + - @` with `'`). |
| AI | Treat AI output as untrusted: validate it against a schema, a closed category enum, no tool access to write data |
| Audit | Append-only `audit_log` for data changes, partner actions, impersonation, report issuing and revoking |
| Web | CSP, HSTS, secure cookies, rate limiting on auth and public verify endpoints, CSRF protection (Server Actions) |
| Dependencies | Renovate/Dependabot, `pnpm audit`, lockfile review |
| Backups | Supabase PITR, plus a monthly restore drill |
| Later | Pen test before the first bank contract. ISO 27001 / SOC 2 readiness (Phase 4). |

## 3. PSD2 / Open Banking

- Use a **licensed AIS provider**. We don't access banks directly.
- Show consent clearly (which accounts, for how long). Track consent expiry (often 90–180 days) and remind users before it lapses.
- Users can disconnect at any time, which deletes the tokens.

## 4. Claim wording & greenwashing safeguards

| ✅ Use | ❌ Avoid (unless conditions are met) |
|---|---|
| "VSME-aligned ESG report", „отчет, изготвен по VSME" | "ESG certificate", "certified" (only with an accredited certification scheme) |
| "Self-declared, prepared with [Product]" | "Verified" (only after a third-party assurer has signed off in the platform) |
| "Calculated according to the GHG Protocol methodology" | "GHG Protocol certified" |
| "Estimated emissions (spend-based)" | "Exact emissions" |
| "ESG Passport" as a product name, with a disclaimer | "Carbon neutral", "climate positive", "eco-friendly company" |

- The disclaimer on every report says, in BG and EN: the report is based on data provided by the company, the methods and factor sources used, and that it is not an audit or assurance unless stated.
- The methodology page is public and versioned.
- **[verify]** the final wording with a Bulgarian lawyer, especially in relation to the consumer-protection rules on environmental claims (Dir. 2024/825) and the use of "сертификат".

## 5. Quality strategy

| Layer | What | Tools | Gate |
|---|---|---|---|
| Calc engine | Golden datasets (5 fictional SMEs with hand-calculated expected results), property tests (totals = sum of lines), unit conversions | Vitest, fast-check | 100% pass, ±0.5% tolerance |
| Parsers | Fixture files for each supported bank format and encoding | Vitest | 100% pass |
| AI categorisation | Labelled eval set (≥ 2,000 BG/EN transactions) with accuracy, macro-F1, scope accuracy and cost per 1k tx | Promptfoo / custom script | No regression > 1 pt. Scope accuracy ≥ 95%. |
| API & RLS | Integration tests against local Supabase. Cross-tenant attack tests. | Vitest + Supabase CLI | 100% pass |
| UI | Storybook stories (BG/EN, light/dark), visual regression | Storybook, Chromatic | Reviewed diffs |
| E2E | Signup → upload → review → dashboard → issue passport → verify page; partner invite flow; bank request flow | Playwright | Pass on every PR |
| Accessibility | axe checks on all pages, keyboard-only E2E for core flows | @axe-core/playwright | 0 serious or critical |
| Performance | LCP < 2.5 s on the dashboard; import of 10k rows < 60 s; recalculation < 10 s | Lighthouse CI, k6 | Budgets enforced |
| i18n | Key parity, no literal strings, glossary terms | Custom script + ESLint | 0 errors |
