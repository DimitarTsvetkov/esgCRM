# @esg/i18n

Bulgarian (default) and English. Rules: `docs/plan/07-i18n-bg-en.md`.

- `messages/bg.json`, `messages/en.json`: every visible string, by namespace. Write BG first.
- `glossary.yaml`: the canonical BG/EN terms, words to avoid, and claims the product must never make.
- `src/format.ts`: `formatNumber`, `formatMoney`, `formatPercent`, `formatEmissions`, `formatEnergy`,
  `formatDate`. Inputs are decimal strings or Decimals, so precision is never lost before display.
- `src/localized.ts`: picks `name_bg` / `name_en` from database rows.

## Checks (all run in CI)

| Check | What fails |
|---|---|
| `pnpm i18n:check` | a key in one language only, different `{placeholders}`, an empty message, a glossary violation (e.g. "транзакции" instead of "трансакции", or "certified"), a key no code uses |
| `esg/no-literal-ui-text` (in `pnpm lint`) | text typed straight into JSX, or in `title`, `alt`, `placeholder`, `aria-label`, instead of `t("…")` |
| `pnpm test` | formatter output per locale, and the checks above |

The language a user picks is kept in a cookie and in their profile, so emails and their next sign-in use it.
