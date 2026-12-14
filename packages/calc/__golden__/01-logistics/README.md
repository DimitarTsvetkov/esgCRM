# Golden dataset 01: Example Logistics Ltd (fictional)

A made-up Bulgarian road haulage company: 14 trucks, 4 delivery vans, a heated warehouse and a
small office. Reporting year 2025. No real company, person or ЕИК.

| File              | What it is                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `activities.json` | The company's activity data, as the app would receive it                                  |
| `workings.csv`    | Hand calculation, line by line (energy conversion, factors, GWP, result). Opens in Excel. |
| `expected.json`   | Expected lines and totals, from the workings                                              |

What it checks:

- Bulgarian factors are used first (national inventory 2026, EEA 2025 grid, AIB 2025 residual mix).
- Litres, gross kWh of gas and kg of wood are converted correctly.
- Wood CO2 is biogenic: reported apart, not in Scope 1. Its CH4 and N2O count.
- Scope 2 has both a location-based and a market-based line, and the two are never added together.
- LPG in litres has no Bulgarian or EU energy content per litre yet, so it is **unfactored**:
  left out of the totals and listed. Flights have no factor yet (category unknown to the engine).

Expected totals: Scope 1 = 162,702.85 kg CO2e, Scope 2 location = 23,400 kg, total (Scope 1 + 2
location) = 186,102.85 kg CO2e = 186.1 t. Market-based Scope 2 = 44,617.2 kg CO2 (shown apart).

Tolerance: ±0.5% on totals and lines, exact on line counts (emissions-calculation skill).
If a factor set changes, add a new golden version rather than editing this one.
