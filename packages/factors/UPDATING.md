# Updating emission factors

New editions come out every year. `pnpm factors:due` lists the sources that should have a newer
edition, and a monthly GitHub Action (`.github/workflows/factor-updates.yml`) opens an issue when
one is due, so an update is never forgotten.

| Source                                      | Usually out      | Set(s)                       |
| ------------------------------------------- | ---------------- | ---------------------------- |
| Bulgaria National Inventory Document (ExEA) | April to May     | `bg-nid-<year>-vN`           |
| EEA grid intensity of electricity           | Autumn           | `eea-grid-<year>-vN`         |
| AIB European Residual Mixes                 | Late May to June | `aib-residual-mix-<year>-vN` |
| IPCC 2006, RED II Annex III                 | Rarely           | —                            |

## Procedure (about one hour per source)

1. Download the new edition and keep a copy in `docs/sources/` (see the README there).
2. Copy the newest set file, for example `src/sets/bg-nid-2026.ts` to `src/sets/bg-nid-2027.ts`.
   Give it a **new id** and set `year` to the inventory or data year.
3. Type the new values exactly as printed. Update every citation: table number, page and edition
   (page numbers move between editions).
4. Register the set in `src/registry.ts`. **Never edit or delete an existing published set**: old
   reports must keep giving the same numbers. To withdraw one, publish a corrected set; mark the
   old one `retired` only in a new version of its file with a new id.
5. Update `src/sources.ts`: `currentEdition`, `currentEditionYear`, `currentDocument`, `setIds`.
6. Add tests with at least one hand-calculated value from the new set.
7. Run `pnpm factors:lock`, then `pnpm test`. The lock adds the new set's fingerprint; it fails if
   any published set was changed.

The lookup picks the latest set whose year is not after the activity year, so 2026 activity uses
2026 factors once they exist and 2025 reports keep the 2025 factors.

## Spend-based factors (EXIOBASE) and the price index (HICP)

- `exiobase-3.8.2-2019-v1` is built by `scripts/exiobase/extract.py` from EXIOBASE 3.8.2
  (`IOT_2019_pxp.zip`, Zenodo record 5589597). Unzip it and run
  `python3 -I scripts/exiobase/extract.py <path>/IOT_2019_pxp`; the script checks its own sums
  against EXIOBASE's AR5 row before printing. Later EXIOBASE versions need a commercial licence.
- `src/spend-map.ts` says which EXIOBASE product each ESG category uses.
- `src/hicp.ts` holds the Eurostat HICP (prc_hicp_aind, 2015 = 100) for BG and EU27. Eurostat
  publishes the previous year's annual average in February. Add a new constant (for example
  `HICP_2027_02`) with the new download; never edit the old one, because past runs used it.
- `src/vat.ts` holds the Bulgarian VAT rates by category. A change gets a new `BG_VAT_TABLE_ID`.
