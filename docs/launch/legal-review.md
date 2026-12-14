# Legal texts: notes for the lawyer (step 2.11)

The app shows draft texts at /bg/legal/terms, /bg/legal/privacy, /bg/legal/dpa and
/bg/legal/subprocessors (English at /en/...). Source: apps/web/src/content/legal/bg.ts and en.ts.
Every statement marked "[проверка]" / "[to check]" needs the lawyer's confirmation.

How acceptance works:

- Sign-up with password: a required tick for the terms and the privacy notice. The versions are
  stored with the account (table legal_acceptances).
- Google or magic-link users tick the same box when they create their company.
- Creating a company: the owner ticks the data processing agreement for the company.
- When a version changes (packages/auth/src/legal.ts), everyone is asked once more before working.
- Versions ending in "-draft" make `pnpm launch:check` fail, so drafts cannot go live by mistake.

Questions for the lawyer:

1. Is the platform (operator) controller for account data and processor for data the company
   enters (employees, counterparties in bank lines)? Is a DPA accepted by tick enough (ЗЗЛД, ОРЗД
   чл. 28, ал. 9 "in writing, including in electronic form")?
2. Liability cap (12 months of fees), governing law and Sofia courts: acceptable for B2B?
3. Retention periods: accounts 30 days after closure, invoices 10 years, logs while the company exists.
4. Sub-processors in the USA (Vercel, Resend, Anthropic, Stripe transfers): DPF or SCCs, and do
   we need a transfer impact assessment?
5. Do we need a DPIA for automatic categorisation with AI?
6. Wording around the ESG Passport under Directive 2024/825 and ЗЗП (ДВ 87/2026): is "not a
   certificate, label or mark" in the terms enough?
7. Cookies: only necessary cookies, so no consent banner. Confirm.
