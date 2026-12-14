# Pilot with 5 SMEs (step 2.11)

Goal: five real Bulgarian SMEs use the platform for one reporting year, from bank file to ESG
Passport, while we fix what gets in their way. No payment during the pilot.

## 1. Who to invite

Pick five companies that differ, so the pilot covers the main data paths:

| Slot | Kind of company | Why |
|---|---|---|
| 1 | Transport or logistics (own vehicles) | fuel litres, the biggest scope 1 case |
| 2 | Small manufacturer | electricity, gas or other heating fuel, waste |
| 3 | Office services (IT, accounting, agency) | mostly spend-based scope 3, travel |
| 4 | Retail or hospitality | several sites, electricity, refrigeration [later] |
| 5 | A company that a buyer or bank already asks for ESG data | the passport's real use |

Good candidates: 5–100 employees, an owner who answers e-mail, one person who handles the bank
statements, and a bank used by others too (so each bank format we add helps more companies).

## 2. Before the first company starts

- [ ] Lawyer reviewed the terms, privacy notice, data processing agreement and sub-processors
      (or the pilot uses only anonymised data until then).
- [ ] Hosted Supabase project in the EU, hosted app, `pnpm launch:check` passes except items
      we agree to leave for the pilot (live Stripe keys can wait: no payment in the pilot).
- [ ] Real Claude key, with a monthly spending limit set in the Anthropic console.
- [ ] Resend domain verified, so invitations and reminders arrive.
- [ ] The first staff owner set with `pnpm staff:role <email> platform_owner`.
- [ ] Each pilot company's plan set to a free pilot (trial extended) by us.

## 3. Timeline (about 8 weeks)

| Week | What happens | What we watch |
|---|---|---|
| 0 | 30-minute call: what the platform does and does not do (no certificate, no rating) | expectations |
| 1 | Company profile wizard, invite team, import 12 months of bank statements | import errors, bank formats |
| 2 | Review categories, add quantities (litres, kWh) | AI categories they change |
| 3 | Footprint and dashboard | numbers they question |
| 4–5 | ESG questionnaire, evidence files | questions they skip or misunderstand |
| 6 | Score, action plan, targets | whether the plan feels useful |
| 7 | Issue the ESG Passport and the VSME report, share a link | who they send it to |
| 8 | 30-minute closing call and a short survey | would they pay, how much |

## 4. Feedback and support

- In the app: **Обратна връзка** (feedback page). We read it in the staff console under
  "Обратна връзка" and mark each message as reviewed after answering.
- When we need to look at their data, we ask for support access from the staff console; the
  owner allows it for 15, 30 or 60 minutes. Never ask for passwords.
- One shared weekly 15-minute slot for questions.

## 5. What we measure

- Time from sign-up to the first footprint, and to the first issued passport.
- Share of transactions categorised automatically and not changed by the user.
- Import failures per bank format (each one becomes a bank template task).
- Questionnaire completeness and the score they reach.
- Feedback messages by kind (problem, idea, question, praise).
- Answer to: "Would you pay for this, and how much per year?"

## 6. What we ask from each company

- Bank statement exports for 12 months in the bank's own format (CSV, XLSX or camt.053).
- With their permission, one **anonymised** sample per bank for us to build bank templates:
  names, IBANs and descriptions replaced, dates and amounts kept.
- Fuel and electricity invoices for the quantities step.
- 30 minutes at the start and at the end.

## 7. Done when

All five companies issued a passport, the problems marked "problem" are fixed or planned, and we
have at least three real bank templates. Then we set prices for launch.
