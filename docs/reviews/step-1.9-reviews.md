# Step 1.9 reviews (2026-12-13)

Phase 1 code (steps 1.1–1.8) checked against the four reviewer checklists in `.claude/agents`.

## Emissions audit: PASS WITH NOTES

Tests: `pnpm --filter @esg/calc test` 19 passed, golden sets 01-logistics and 02-it-services match.

Hand-checks:
- 01-logistics A1, diesel 48,000 l: 48,000 × 36 MJ/l = 1.728 TJ. CO₂ 1.728 × 74,930 = 129,479.04 kg;
  CH₄ 1.728 × 2.45 = 4.2336 kg × 29.8 = 126.16 kg; N₂O 1.728 × 4.82 = 8.32896 kg × 273 = 2,273.81 kg.
  Total 131,879.01 kg. Engine: 131,879.007360 kg. ✓
- 02-it-services T1, cloud hosting €2,400 with 20% VAT: 2,000 × 104.99 / 142.5 = 1,473.54 (2019 prices)
  × 0.198805 = 292.95 kg. Engine: 292.947887 kg. ✓

Static checks: Decimal for all stored values; no I/O, time or randomness in packages/calc; every line carries
its factor set, version, factor id and match step; Scope 2 location and market never summed; a payment with
a quantity gives no spend line; factor year = year of the period start; GWP AR6.

Findings:
- [MAJOR, fixed] The database accepted a run whose totals were not the sum of its lines, and a passport whose
  figures, period or company differed from its run. Migration 0018 checks both (`run_totals_mismatch`,
  `snapshot_mismatch`, `run_required`), with tests.
- [MINOR, open] Electricity with a location factor but no market factor is listed as "not counted" although
  its location-based figure is counted. Only matters when a residual-mix value is missing.
- [MINOR, open] Refunds (money in) are not netted against purchases.

## Security review: PASS WITH NOTES

`pnpm audit --prod`: no known vulnerabilities.

- [HIGH, fixed] An owner or admin could call `issue_report` directly with figures of their own, and a
  contributor could save a run with totals that do not match its lines. Fixed by migration 0018.
- [MEDIUM, fixed] No security headers. Added: frame-ancestors 'none', X-Frame-Options, nosniff,
  Referrer-Policy, Permissions-Policy, HSTS in production. A script CSP with nonces comes with production.
- [MEDIUM, open, in TODO.md] No rate limiting on the public check page and sign-in (needs the hosting setup).
- [LOW, open] Calculations run with the user's own rights, so a contributor can still save made-up lines
  that add up. Moving the calculation to a background job with the service key (Trigger.dev) closes this.
- Checked and fine: RLS on every tenant table with cross-tenant tests; server actions check `can()` and
  take the organisation from the session, never the form (invitations re-check in the database);
  service key used only by the Stripe webhook and billing actions after an owner check; webhook signature
  checked; uploads limited to 20 MB and parsed, never stored; CSV exports are formula-safe; AI calls send
  masked descriptions only; check page is noindex and uses 60-bit codes; invoices owner-only and permanent.

## Translations review: PASS WITH NOTES

`pnpm i18n:check`: 744 keys, same in BG and EN, glossary respected, all used. The literal-string ESLint rule passes.

- Tone recorded in docs/plan/07 §4: in-app text uses lower-case „вие" („Изберете план"); buttons use the short
  imperative common in Bulgarian software („Добави", „Изчисли"). Both are used consistently.
- [MINOR, open] A few BG button labels are much longer than EN („Към въглеродния отпечатък"); buttons don't
  have a fixed width and the mobile checks show no sideways scrolling.

## ESG domain review: APPROVE WITH CHANGES

- [MAJOR, fixed] The passport disclaimer said it was prepared "following the VSME standard". The passport
  covers greenhouse gases only, so it now says the figures follow the GHG Protocol, are presented as in VSME
  disclosure B3, and that it is not a full VSME report.
- [MINOR, open] Market-based Scope 2 uses the residual mix for all electricity; guarantees of origin and
  supplier-specific factors are not supported yet (phase 2).
- [MINOR, open] Office rent is counted spend-based under Scope 3 category 8. Fine for SMEs without
  metered energy for the premises; if they enter the energy, they should leave the rent out.
- No "certified", "verified", "carbon neutral" or "green company" wording in either language.
