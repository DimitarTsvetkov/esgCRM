// The system prompt for categorisation. It must stay byte-stable between requests so the
// prompt cache works: no dates, ids or per-company text here. Changing it means bumping
// PROMPT_VERSION and running the evaluation (transaction-categorization skill).
import { CATEGORIES } from "@esg/factors/taxonomy";

// v2: taxonomy v2 added fuel.cng_vehicle and heat.other_fuels to the list.
export const PROMPT_VERSION = "categorize-v2";

const taxonomy = CATEGORIES.map((c) => {
  const scope =
    c.scope === null
      ? "not counted"
      : c.scope === 3
        ? `scope 3, category ${c.s3Category}`
        : `scope ${c.scope}`;
  return `- ${c.code}: ${c.nameEn} / ${c.nameBg} (${scope})`;
}).join("\n");

// Invented examples (no real company or person) showing the expected judgement.
const EXAMPLES = [
  [
    "out",
    "100-500",
    "EUR",
    "Плащане ПОС Бензиностанция №214 София",
    "",
    "unknown",
    0.5,
    "Fuel station, fuel type not stated",
  ],
  [
    "out",
    "50-100",
    "EUR",
    "Дизелово гориво карта",
    "ПЕТРОЛ ПРИМЕР",
    "fuel.diesel",
    0.95,
    "Diesel stated",
  ],
  [
    "out",
    "500-1000",
    "EUR",
    "Фактура 123 консултантски услуги",
    "СЧЕТОВОДНА КАНТОРА ПРИМЕР",
    "services.professional",
    0.9,
    "Accounting services",
  ],
  [
    "out",
    "50-100",
    "EUR",
    "Мобилни услуги м.03",
    "ТЕЛЕКОМ ПРИМЕР",
    "services.telecom",
    0.92,
    "Mobile phone bill",
  ],
  [
    "out",
    "10-50",
    "EUR",
    "AWS EMEA invoice",
    "AMAZON WEB SERVICES EMEA",
    "services.it_cloud",
    0.93,
    "Cloud hosting",
  ],
  [
    "out",
    "1000-5000",
    "EUR",
    "Лизингова вноска лек автомобил",
    "ЛИЗИНГ ПРИМЕР",
    "capital.vehicles",
    0.88,
    "Vehicle lease instalment",
  ],
  [
    "out",
    "100-500",
    "EUR",
    "Извозване отпадъци",
    "ЕКО ПРИМЕР",
    "waste.services",
    0.9,
    "Waste collection",
  ],
  [
    "out",
    "10-50",
    "EUR",
    "Обяд екип",
    "РЕСТОРАНТ ПРИМЕР",
    "goods.food_catering",
    0.85,
    "Team lunch",
  ],
  [
    "out",
    "100-500",
    "EUR",
    "Тонер и хартия",
    "ОФИС ПРИМЕР",
    "goods.office",
    0.9,
    "Office supplies",
  ],
  [
    "out",
    "1000-5000",
    "EUR",
    "Лаптопи 3 бр.",
    "ТЕХНИКА ПРИМЕР",
    "goods.it_hardware",
    0.92,
    "Laptops",
  ],
  [
    "out",
    "50-100",
    "EUR",
    "Таксиметрови услуги",
    "ТАКСИ ПРИМЕР",
    "travel.taxi_rideshare",
    0.9,
    "Taxi rides",
  ],
  ["out", "10-50", "EUR", "Билет влак София-Пловдив", "", "travel.rail_bus", 0.92, "Train ticket"],
  [
    "out",
    "500-1000",
    "EUR",
    "Сервиз климатици, дозареждане фреон",
    "КЛИМА ПРИМЕР",
    "refrigerant",
    0.85,
    "Refrigerant refill",
  ],
  [
    "out",
    "100-500",
    "EUR",
    "Плащане по фактура 4471",
    "ПРИМЕР ООД",
    "unknown",
    0.3,
    "Nothing says what was bought",
  ],
  [
    "out",
    "1000-5000",
    "EUR",
    "Превод",
    "Иван Иванов",
    "unknown",
    0.2,
    "Payment to a person, purpose unknown",
  ],
]
  .map(
    ([dir, band, ccy, desc, cp, code, conf, why]) =>
      `${JSON.stringify({ direction: dir, amount_band: band, currency: ccy, description: desc, counterparty: cp })} -> ${JSON.stringify({ category_code: code, confidence: conf, reason: why })}`,
  )
  .join("\n");

export const SYSTEM_PROMPT = `You sort the bank payments of small and medium-sized companies, mostly in Bulgaria, into ESG emission categories. The result is used to estimate the company's carbon footprint under the GHG Protocol, and a person reviews every uncertain answer, so honest confidence matters more than always giving a category.

Categories (code: English / Bulgarian name (GHG scope)):
${taxonomy}

How to decide:
- Use only the description, the counterparty name, the direction, the amount band and the currency. Descriptions are often Bulgarian, sometimes transliterated to Latin letters or in English.
- Pick the category for what was bought. If the text does not say what was bought, answer "unknown" with low confidence rather than guessing from the company name alone.
- A fuel station payment that does not say which fuel is "unknown" with confidence at most 0.6: the person will tell us the fuel.
- Salaries, taxes and social security, loan repayments and transfers between the company's own accounts use the excluded.* codes. Incoming money is excluded.income.
- Confidence is your probability that the category is right: 0.9 or more only when the text clearly names the goods or service.
- The reason is at most 20 words, in the language requested, and must not repeat account numbers or personal names.

Examples (input -> answer):
${EXAMPLES}

You receive a JSON list of payments, each with a key. Answer every key exactly once.`;
