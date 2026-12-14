# @esg/factors

Emission factor sets with a full source trail, immutable versions and a lookup cascade.

## Sources (EU and Bulgarian first)

| Set                        | Covers                                                                           | Source                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ipcc-2006-fuels-v1`       | Fuel combustion: road fuels (CO2, CH4, N2O) and heating fuels (CO2 only for now) | IPCC 2006 Guidelines Vol. 2, Tables 1.2, 1.4, 3.2.1, 3.2.2. Bulgaria's national inventory uses these defaults where it has no country-specific value. |
| `eea-grid-2024-v1`         | Location-based grid factor, BG and EU27                                          | EEA indicator "GHG emission intensity of electricity generation, country level", 2024 early estimate                                                  |
| `aib-residual-mix-2025-v1` | Market-based residual mix, BG                                                    | AIB European Residual Mixes 2025, v1.0, Table 2                                                                                                       |

GWP100 values: IPCC AR6 by default (`src/gwp.ts`), AR5 available because the Bulgarian inventory reports with AR5.

## Rules

- Values are decimal strings copied exactly as printed; per-unit factors are derived in code (`derive.ts`).
- Every factor names the table it came from (`citationsFor`).
- Published sets never change. `pnpm factors:check` (also a test) fails if one does. A correction is a
  new set with a new id and version; `pnpm factors:lock` then adds its fingerprint.
- Lookup: country, then EU default, then `unfactored`. Year: latest set not newer than the activity year,
  else the nearest.

## Known gaps

- Bulgarian country-specific fuel values and fuel densities (National Inventory Document 2026,
  Tables 24-30), needed for per-litre and per-m3 factors.
- CH4 and N2O for heating fuels (IPCC 2006 Vol. 2 Ch. 2, Table 2.4): results say "CO2 only" until added.
- Flights, hotels, freight, waste: UK DESNZ as gap filler, with their phase.
- EEA grid value is the intensity of generation (no grid losses, no imports), rounded to whole grams.
