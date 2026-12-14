# Emission factor sources: loader notes

| Source | Content | Format | Update | Loader notes |
|---|---|---|---|---|
| UK DESNZ GHG conversion factors | Fuels (L, kWh, kg), vehicles (km by size/fuel), freight (tonne-km), flights, hotels, waste, materials, refrigerants | XLSX "full set" | Annually (around June) | Parse the "Fuels", "Passenger vehicles", "Freight", "Business travel", "Waste disposal" and "Refrigerant & other" sheets. Keep the kg CO₂e total plus the CO₂/CH₄/N₂O split. Attribution: Open Government Licence. |
| EEA / national grid intensity (BG) | g CO₂e/kWh for electricity consumption | CSV / table | Annually | One row per year. Record the exact source table and whether T&D losses are included **[verify which basis we use]**. |
| AIB European Residual Mix | Residual mix g CO₂/kWh per country | PDF/XLSX | Annually (around May) | Used for market-based Scope 2 when the supplier has no specific factor |
| EXIOBASE (MRIO) | kg CO₂e per € by product group and country | Large matrices | Periodic | Pre-compute a lookup table: our category → EXIOBASE product → BG factor (or EU avg). Record the price base year and deflate with Eurostat HICP. |
| IPCC AR6 | GWP100 values | Table | Rarely | Static table in code with a citation |

## Category → factor key mapping (examples)

| Our category | Scope | Preferred activity factor | Spend fallback |
|---|---|---|---|
| `fuel.diesel` | 1 | DESNZ diesel (average biofuel blend), kg CO₂e/L | EXIOBASE petroleum products |
| `fuel.petrol` | 1 | DESNZ petrol, kg CO₂e/L | EXIOBASE petroleum products |
| `fuel.lpg_vehicle` | 1 | DESNZ LPG, kg CO₂e/L | EXIOBASE |
| `heat.natural_gas` | 1 | DESNZ natural gas, kg CO₂e/kWh (gross CV) | EXIOBASE gas distribution |
| `electricity.grid` | 2 | BG grid factor, kg CO₂e/kWh | spend → kWh via average BG business tariff |
| `heat.district` | 2 | District-heat factor **[verify BG source]** | EXIOBASE steam & hot water |
| `travel.air` | 3 (cat 6) | DESNZ flights by haul, kg CO₂e/pkm | EXIOBASE air transport |
| `travel.hotel` | 3 (cat 6) | DESNZ hotel nights (BG) | EXIOBASE accommodation |
| `freight.road` | 3 (cat 4) | DESNZ HGV, kg CO₂e/tkm | EXIOBASE land transport |
| `services.it_cloud` | 3 (cat 1) | — | EXIOBASE computer services |
| `goods.office_supplies` | 3 (cat 1) | — | EXIOBASE paper/products |
| `capital.vehicles` | 3 (cat 2) | — | EXIOBASE motor vehicles |
| `waste.mixed` | 3 (cat 5) | DESNZ waste, kg CO₂e/t | EXIOBASE waste services |

Average fuel prices for hybrid spend → litres: use the monthly Bulgarian average retail prices from a documented public source **[verify source]**, stored as a versioned dataset.
