# VSME catalogue: working draft (verify against the latest EFRAG publication)

## Basic Module

| Code | Topic | Key datapoints (draft) | Type / unit | Source |
|---|---|---|---|---|
| B1 | Basis for preparation | module_chosen, reporting_period, legal_form, nace, balance_sheet_total, turnover, employees, countries_of_operation, sites[], certifications[], subsidiaries_included | mixed | profile |
| B2 | Practices, policies, future initiatives | per topic: has_practice(bool), has_policy(bool), publicly_available(bool), has_targets(bool), description(text) | bool/text | manual |
| B3 | Energy & GHG | energy_total_mwh, energy_renewable_mwh, energy_nonrenewable_mwh, (by fuel / electricity), scope1_tco2e, scope2_location_tco2e, scope2_market_tco2e (opt), scope3_tco2e (opt), ghg_intensity_per_turnover | number t/MWh | **calc** |
| B4 | Pollution | pollutants_reported_under_law[]: pollutant, medium(air/water/soil), amount, unit | table | manual |
| B5 | Biodiversity | sites_in_or_near_sensitive_areas[], land_use_total_m2, sealed_area_m2, nature_oriented_area_m2 | table/number | manual (later: geo lookup) |
| B6 | Water | water_withdrawal_m3, water_withdrawal_in_stress_areas_m3, water_consumption_m3 (if relevant) | m³ | manual / bills |
| B7 | Resources, circularity, waste | circular_principles(text), waste_total_t, waste_hazardous_t, waste_nonhazardous_t, waste_recycled_or_reused_t, material_flows (if relevant) | t | manual |
| B8 | Workforce general | employees_by_contract(permanent/temporary), by_gender, by_country, turnover_rate | count/% | profile / HR |
| B9 | Health & safety | recordable_accidents, accident_rate, fatalities | count/rate | HR |
| B10 | Remuneration, bargaining, training | pay_at_or_above_min_wage(bool), gender_pay_gap_pct, collective_agreement_coverage_pct, avg_training_hours_by_gender | %/hours | HR |
| B11 | Corruption & bribery | convictions_count, fines_eur | count/€ | manual |

## Comprehensive Module (Phase 4)

C1 strategy & business model · C2 practices/policies details · C3 GHG reduction targets & transition · C4 climate risks · C5 additional workforce characteristics · C6 human-rights policies & processes · C7 severe human-rights incidents · C8 revenues from certain sectors / benchmark exclusion · C9 gender diversity ratio in governance body

## Typical relevance by sector (guidance hints)

| Sector (NACE) | Emphasise |
|---|---|
| H (transport & logistics) | Scope 1 fuel, fleet, B9 accidents |
| C (manufacturing) | Energy, B4 pollution, B7 waste, B9 |
| J (IT) | Scope 2 electricity, Scope 3 cloud/hardware, B10 training |
| G (trade) | Scope 3 purchased goods, transport, packaging waste |
| I (accommodation & food) | Energy, water, food waste |
| F (construction) | Fuel, materials, waste, safety |
