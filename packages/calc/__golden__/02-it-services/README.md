# Golden dataset 02: Example Software Ltd (fictional)

A made-up Bulgarian software company, 12 people, one rented office, VAT-registered. Reporting
year 2025. No real company, person or ЕИК.

| File              | What it is                                                         |
| ----------------- | ------------------------------------------------------------------ |
| `activities.json` | Its categorised bank payments and one electricity quantity         |
| `workings.csv`    | Hand calculation, line by line. Opens in Excel.                    |
| `expected.json`   | Expected lines and totals, from the workings                       |

What it checks:

- Spend-based Scope 3: VAT is taken out at the Bulgarian rate for the category (20 %, 9 % for
  the hotel, none for bank fees; not taken out for flights and rent, where the rate is unclear),
  the amount is brought to 2019 prices with the Bulgarian HICP (104.99 / 142.5), then multiplied
  by the EXIOBASE 3.8.2 factor for Bulgaria.
- The electricity bills (T10) are counted once, from the 18,000 kWh in A1, not from the spend.
- Diesel paid without litres is listed as "needs quantity"; an unclear payment as
  "uncategorised"; raw materials as "no factor". None of them is in the totals.
- Salaries are not counted at all.

Expected totals: Scope 2 location = 3,510 kg, Scope 3 = 8,147.57 kg, total = 11,657.57 kg CO2e
= 11.7 t. Market-based Scope 2 = 6,692.58 kg CO2 (shown apart).

Tolerance: ±0.5% on totals and lines, exact on line counts.
