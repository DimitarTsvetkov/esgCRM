# 07: Internationalisation (Bulgarian + English)

## 1. Rules

- **Default locale: `bg`.** Routes are `/bg/...` and `/en/...`. The choice is saved in the user profile and a cookie. Emails and PDFs use the recipient's locale, or the report's chosen locale.
- **Messages:** `messages/bg.json` and `messages/en.json`, organised by namespace (`dashboard`, `ingest`, `review`, `questionnaire`, `reports`, `crm`, `common`, `errors`, `emails`). Use the ICU MessageFormat for plurals. Bulgarian plurals need the `one` / `other` forms, plus correct agreement of gender and the definite article.
- **No string concatenation.** Use whole sentences with placeholders.
- **Data-driven labels** (categories, NACE, VSME datapoints, actions) are stored in the database or YAML with `name_bg` / `name_en` columns, not in the message files.
- **Fonts:** Inter or another font with full Cyrillic support. Test Bulgarian-specific glyph forms (the "Bulgarian Cyrillic" locale features with `lang="bg"`).
- **Length:** design for BG text being 15–30% longer than EN. No fixed-width buttons, and tooltips for long table headers.
- **CI check:** a script fails the build if any key exists in one file but not the other, or if any JSX has literal text (via an ESLint rule such as `eslint-plugin-i18next` / `no-literal-string`).

## 2. Formatting

| Item | bg | en |
|---|---|---|
| Number | `1 234 567,89` (narrow no-break space as the thousands separator, comma as the decimal) | `1,234,567.89` |
| Currency | `1 234,50 €` | `€1,234.50` |
| Date | `12.12.2026 г.` (short: `12.12.2026`) | `12 Dec 2026` |
| Percent | `12,5 %` | `12.5%` |
| Emissions | `12,4 т CO₂e` | `12.4 tCO₂e` |
| Energy | `48,2 MWh` (or `МВтч` in formal reports; choose one and stay consistent; recommended: `MWh`, as widely understood) | `48.2 MWh` |

Always use `Intl.NumberFormat(locale, …)` through `packages/i18n/format.ts` helpers: `formatEmissions(kg, locale, {unit:'t'})`, `formatMoney(eur, locale)`, `formatEnergy(kwh, locale)`.

**Historic BGN amounts:** keep the original amount and currency, convert to EUR at 1.95583, and show "(converted from BGN)" in drill-downs.

## 3. Glossary (canonical terms; use them consistently)

| English | Български | Notes |
|---|---|---|
| ESG report | ESG отчет | |
| ESG Passport | ESG паспорт | Product name for the 1–2 page report |
| Sustainability reporting | Отчитане на устойчивостта | |
| Disclosure | Оповестяване | |
| Double materiality assessment | Двойна оценка на съществеността | |
| Material topic | Съществена тема | |
| Stakeholders | Заинтересовани страни | |
| Greenhouse gases (GHG) | Парникови газове (ПГ) | |
| Carbon footprint | Въглероден отпечатък | |
| Emissions | Емисии | |
| Scope 1 / 2 / 3 | Обхват 1 / 2 / 3 | |
| Direct emissions | Преки емисии | |
| Indirect emissions | Непреки емисии | |
| Emission factor | Емисионен фактор | |
| CO₂ equivalent (CO₂e) | CO₂ еквивалент (CO₂e) | |
| Location-based / Market-based | На база местоположение / На пазарна база | |
| Value chain | Верига на стойността | |
| Supply chain | Верига на доставки | |
| Supplier | Доставчик | |
| Energy consumption | Енергийно потребление | |
| Renewable energy | Възобновяема енергия | |
| Intensity (per revenue) | Интензитет (на приход) | |
| Base year / Target year | Базова година / Целева година | |
| Reduction target | Цел за намаляване | |
| Action plan | План за действие | |
| Data completeness | Пълнота на данните | |
| Data quality | Качество на данните | |
| Evidence | Доказателство / Доказателства | |
| Data request | Заявка за данни | |
| Questionnaire | Въпросник | |
| Not applicable | Неприложимо | |
| Workforce / Own workforce | Работна сила / Собствена работна сила | |
| Work accident | Трудова злополука | |
| Gender pay gap | Разлика в заплащането по пол | |
| Collective agreement | Колективен трудов договор | |
| Anti-corruption | Противодействие на корупцията | |
| Policy | Политика | |
| Governance | Управление | |
| EU Taxonomy | Таксономия на ЕС | |
| Do no significant harm (DNSH) | Принцип „ненанасяне на значителни вреди" | |
| Key performance indicator (KPI) | Ключов показател за ефективност (КПЕ) | |
| Assurance (limited) | Изразяване на (ограничена) сигурност | Formal audit term |
| Third-party audit | Одит от трета страна | |
| Deforestation | Обезлесяване | EUDR module |
| Due diligence statement | Декларация за надлежна проверка | EUDR module **[verify official BG wording]** |
| Accounting firm | Счетоводна кантора / счетоводна фирма | |
| Unified Identification Code | ЕИК (Единен идентификационен код) | |
| Dashboard | Табло | |
| Upload | Качване | |
| Transactions | Трансакции | Both "транзакции" and "трансакции" are used; pick **трансакции** (official BG spelling per БАН) |
| Review | Преглед | |
| Issue report | Издаване на отчет | |
| Verification code | Код за проверка | |
| Valid until | Валиден до | |
| Revoked | Анулиран | |

The full machine-readable glossary lives in `packages/i18n/glossary.yaml`. The `i18n-reviewer` agent enforces it.

## 4. Tone of voice

- **BG:** polite plural „Вие" with a capital in direct address in formal texts (emails and reports). In-app UI may use lower-case „вие" for a friendlier tone. **Decided (step 1.9):** in-app text uses lower-case „вие" („Изберете план", „данните ви"); buttons use the short imperative common in Bulgarian software („Добави", „Изчисли", „Запази"). Emails and reports use „Вие" with a capital. Keep it plain, avoid bureaucratic phrasing, and explain jargon in tooltips.
- **EN:** plain British/International English, short sentences.
- Never copy wording from competitors. All copy is original.
