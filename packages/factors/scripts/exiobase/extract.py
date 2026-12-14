"""Builds the EXIOBASE spend-based factor table used by packages/factors.

Input: EXIOBASE 3.8.2, IOT_2019_pxp.zip (Zenodo record 5589597, CC BY-SA 4.0), unzipped.
Output: JSON on stdout with kg CO2e per EUR (basic prices, 2019) for each product we map,
for Bulgaria and for the EU27 (output-weighted average of the 27 member states).

Method: satellite/M.txt holds total (direct + supply chain) emissions per million EUR of each
product. Gases are added with GWP100 AR6 (IPCC AR6 WG1 Table 7.15 via GHG Protocol, Aug 2024):
CO2 fossil 1; CH4 fossil 29.8 (combustion, fuel extraction, refining); CH4 non-fossil 27.0
(agriculture, waste); N2O 273; SF6 24300. HFC and PFC are given in kg CO2-eq by EXIOBASE and
used as given. Biogenic CO2 (waste) is left out, as the GHG Protocol reports it apart.
Check: with AR5 values (28, 265, 23500) and biogenic CO2 added, this reproduces EXIOBASE's own
"GHG emissions AR5 (GWP100)" impact row (see check() below).

Run: python3 -I extract.py /path/to/IOT_2019_pxp > factors.json
"""
import json
import sys

import pandas as pd

PRODUCTS = [
    "p21.2", "p30", "p29", "p34", "p41", "p55", "p60.2", "p62", "p64", "p65", "p70", "p72", "p74",
]
EU27 = ["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE",
        "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"]
AR6 = {"ch4_fossil": 29.8, "ch4_non_fossil": 27.0, "n2o": 273.0, "sf6": 24300.0}
AR5 = {"ch4_fossil": 28.0, "ch4_non_fossil": 28.0, "n2o": 265.0, "sf6": 23500.0}


def weight(row: str, gwp: dict, biogenic: bool = False) -> float:
    if row.startswith("CO2"):
        return 1.0 if biogenic or "biogenic" not in row else 0.0
    if row.startswith("CH4"):
        return gwp["ch4_non_fossil"] if ("agriculture" in row or "waste" in row) else gwp["ch4_fossil"]
    if row.startswith("N2O"):
        return gwp["n2o"]
    if row.startswith("SF6"):
        return gwp["sf6"]
    if row.startswith("HFC") or row.startswith("PFC"):
        return 1.0
    return 0.0


def ghg(M: pd.DataFrame, gwp: dict, biogenic: bool = False) -> pd.Series:
    w = pd.Series({r: weight(r, gwp, biogenic) for r in M.index})
    w = w[w != 0]
    return M.loc[w.index].mul(w, axis=0).sum()


def main(root: str) -> None:
    M = pd.read_csv(f"{root}/satellite/M.txt", sep="\t", header=[0, 1], index_col=0)
    impacts = pd.read_csv(f"{root}/impacts/M.txt", sep="\t", header=[0, 1], index_col=0)
    x = pd.read_csv(f"{root}/x.txt", sep="\t", index_col=[0, 1])["indout"]
    products = pd.read_csv(f"{root}/products.txt", sep="\t")
    name_of = dict(zip(products["CodeNr"], products["Name"]))

    # Check against EXIOBASE's own AR5 row.
    ar5 = impacts.loc["GHG emissions AR5 (GWP100) | GWP100 (IPCC, 2010)"]
    mine = ghg(M, AR5, biogenic=True)
    big = ar5 > 1
    ratio = (mine[big] / ar5[big])
    assert abs(ratio.min() - 1) < 1e-6 and abs(ratio.max() - 1) < 1e-6, (ratio.min(), ratio.max())

    total = ghg(M, AR6)
    out = []
    for code in PRODUCTS:
        name = name_of[code]
        bg = float(total[("BG", name)]) / 1e6
        weights = pd.Series({c: float(x[(c, name)]) for c in EU27})
        values = pd.Series({c: float(total[(c, name)]) / 1e6 for c in EU27})
        eu = float((values * weights).sum() / weights.sum())
        out.append({"code": code, "name": name, "BG": f"{bg:.6g}", "EU27": f"{eu:.6g}",
                    "bgOutputMEur": f"{float(x[('BG', name)]):.6g}"})
    json.dump(out, sys.stdout, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1])
