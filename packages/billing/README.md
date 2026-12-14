# @esg/billing

Plans, the 14-day trial, plan limits, Stripe subscriptions and the app's own Bulgarian invoices
(step 1.8).

- `src/plans.ts`: plans, prices (euro cents without VAT) and limits. The database enforces the same
  people limits (`private.member_limit` in `packages/db/migrations/0017_billing_rls.sql`); a test
  checks they match.
- `src/access.ts`: what an organisation may do now (trial, active, past due, trial ended, inactive).
  The database blocks new uploads, calculations and reports without access; viewing never stops.
- `src/stripe.ts`: Checkout (Stripe Tax, VAT number collection, BG/EN), customer portal.
- `src/webhook.ts`: webhook handling; each event is handled once (`stripe_events`) and the latest
  object is fetched from Stripe.
- `src/invoice.ts`: turns a paid Stripe invoice into an invoice under the Bulgarian VAT Act (art. 114).
  Numbers come from `public.record_invoice`: one gap-free ten-digit series.

## Setting up Stripe (test mode)

1. Fill in `.env.local`: `STRIPE_SECRET_KEY` (sk_test_…), `SUPABASE_SERVICE_ROLE_KEY`, `SELLER_*`.
2. `pnpm --filter @esg/billing billing:setup` creates products, prices (by lookup key) and portal settings.
3. In the Stripe dashboard: turn on Stripe Tax with a Bulgarian registration, and turn off Stripe's
   own invoice emails (the legal invoice is the app's).
4. Webhook: `stripe listen --forward-to localhost:3000/api/stripe/webhook` and copy the `whsec_…`
   into `STRIPE_WEBHOOK_SECRET` (in production, an endpoint with the events `billing:setup` prints).
5. Test card: 4242 4242 4242 4242, any future date, any CVC.

If the seller already issues invoices from other software, set the next number once before the first
invoice (one series per seller): `update invoice_series set next_number = <n>;`.
