---
name: testing-quality
description: Testing and quality conventions for the ESG CRM - Vitest unit tests, golden datasets for the calculation engine, parser fixtures, RLS/cross-tenant tests, Playwright E2E in BG and EN, axe accessibility checks, Storybook visual tests, AI eval gates, CI setup. Use when writing tests, setting up CI, or defining "done" for a feature.
---

# Testing & quality

Strategy table: `docs/plan/08-security-compliance-quality.md` §5.

## Definition of done (every feature)

- [ ] Unit tests for the logic (Vitest), co-located as `*.test.ts`
- [ ] RLS test if a table or policy changed
- [ ] Storybook story for each new UI component (light/dark × BG/EN)
- [ ] Playwright E2E if a critical flow changed (run it in both locales)
- [ ] axe check: 0 serious or critical
- [ ] Typecheck, lint, `i18n:check` all green
- [ ] Relevant reviewer agents run, and findings resolved

## Golden datasets (calc)

- Location: `packages/calc/__golden__/<company>/`, containing `input.json`, `expected.json` and `workings.xlsx` (hand calculation, reviewed by the domain expert).
- Five companies: logistics (fleet-heavy), IT (electricity + cloud), manufacturer (gas + materials), retailer (purchased goods), restaurant (energy + food + water).
- Assert: line count exact, per-scope totals within ±0.5%, provenance fields present, `unfactored` lines listed.

## Fixtures

- Parsers: `packages/ingest/__fixtures__/` (anonymised, never real client data)
- Seed data: `packages/db/seed/` creates 3 fictional orgs per workspace type, for previews and E2E

## E2E critical paths

1. Sign up (BG) → onboarding → upload CSV → review → dashboard shows totals
2. Issue ESG Passport → open the verify page via QR URL → status Valid
3. Partner bulk-invites clients → client accepts → partner sees the stage change
4. Bank sends a data request → SME shares a report → bank sees it submitted
5. Revoke a report → the verify page shows Revoked

## CI (GitHub Actions)

`install → typecheck → lint → i18n:check → unit → golden → integration (Supabase local) → build → e2e (preview) → lighthouse + axe`

AI evals run on demand and on any change in `packages/ai/prompts/**`.
