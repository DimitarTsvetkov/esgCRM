---
name: i18n-bg-en
description: Bulgarian/English localisation rules - next-intl messages, ICU plurals, locale formatting of numbers/dates/currency/emission units, BGN→EUR handling, and the canonical BG/EN ESG glossary. Use whenever adding or changing any user-facing text, email, PDF label, number/date display, or translation file.
---

# i18n: Bulgarian & English

Full rules and glossary: `docs/plan/07-i18n-bg-en.md`. Machine glossary: `packages/i18n/glossary.yaml`.

## Rules

1. **No literal UI strings.** Use `const t = useTranslations('namespace')` (client) or `getTranslations` (server). Keys are `namespace.section.item` in camelCase.
2. **Add every key to both** `messages/bg.json` and `messages/en.json` in the same change. Write BG first (it's the default locale). Use natural Bulgarian, not a literal translation of the English.
3. **Use ICU for plurals and variables:** `"{count, plural, one {# трансакция} other {# трансакции}}"`. Never concatenate.
4. **Use the glossary terms exactly.** For example Обхват 1/2/3, емисионен фактор, пълнота на данните, ESG паспорт, трансакции.
5. **Formatting only through helpers:** `formatNumber`, `formatMoney`, `formatEmissions`, `formatEnergy`, `formatPercent`, `formatDate` from `packages/i18n/format.ts`. These wrap `Intl` with `bg-BG` / `en-GB`.
6. **Currency:** EUR. Historic BGN shows the original + EUR (1.95583) with a note.
7. **Data labels from the DB:** use `name_bg` / `name_en` through `localized(row, locale)`.
8. **Emails and PDFs** use the recipient's or report's locale, not the sender's UI locale.
9. **Server errors** return error *codes*. The UI translates them (`errors.import.encodingUnsupported`).
10. **Put `lang`** on `<html>` per locale. Dates follow the BG convention `12.12.2026 г.` in long form.

## Checklist

- [ ] `pnpm i18n:check` passes (key parity, no unused keys)
- [ ] ESLint `no-literal-string` passes
- [ ] Glossary terms respected
- [ ] Tested the screen in BG for overflow
- [ ] Then run the `i18n-reviewer` agent for larger UI changes
