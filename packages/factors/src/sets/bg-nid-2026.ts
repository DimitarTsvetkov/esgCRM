// Bulgaria's national greenhouse gas inventory, submission April 2026 (inventory year 2024).
// Executive Environment Agency (ExEA), "Bulgaria's National Inventory Document - April 2026".
// These are the factors Bulgaria itself reports with, so they take priority over EU defaults.
//
// Values are copied as printed. Where the document prints t/TJ, the value here is kg/TJ, which is
// the printed number times 1000 (a decimal-point shift, no rounding).
// Stationary CH4/N2O use the "Commercial / Institutional" column of Tables 28 and 29, which fits
// offices, shops, warehouses and most SMEs. Solid fuel NCVs use the "Industry" column of Table 30.
//
// Do not edit a published set: add a new version.
import type { Citation, FactorSet, FuelFactor } from "../types";

const NID_URL =
  "https://cdn.climatepolicyradar.org/navigator/BGR/2026/bulgaria-national-inventory-report-nir-2026_bc6fa7da85f72b38b323d71da319342f.pdf";

function nid(location: string): Citation {
  return {
    title:
      "Bulgaria's National Inventory Document - April 2026 (greenhouse gas inventory 1988-2024)",
    publisher: "Executive Environment Agency (ExEA), Ministry of Environment and Water, Bulgaria",
    url: NID_URL,
    location,
    edition: "April 2026 submission to the UNFCCC and the EU",
    retrievedOn: "2026-12-12",
  };
}

const C = {
  t23: "nid.t23",
  t26: "nid.t26",
  t27: "nid.t27",
  t28_29: "nid.t28-29",
  t30: "nid.t30",
  gcv: "nid.p78.gcv",
  t84: "nid.t84",
  t85: "nid.t85",
  red2: "red2.annex3",
  ipccNcv: "ipcc2006.v2.ch1.t1.2",
} as const;

function heat(
  key: string,
  values: Pick<FuelFactor, "ncvTjPerGg" | "co2KgPerTj" | "ch4KgPerTj" | "n2oKgPerTj"> &
    Partial<FuelFactor>,
  cite: FuelFactor["cite"],
  notes?: string,
): FuelFactor {
  return {
    kind: "fuel",
    key,
    region: "BG",
    carbon: "fossil",
    ...values,
    cite: { ch4n2o: C.t28_29, ...cite },
    ...(notes ? { notes } : {}),
  };
}

export const BG_NID_2026_V1: FactorSet = {
  meta: {
    id: "bg-nid-2026-v1",
    name: "Bulgaria national inventory factors (NID April 2026, year 2024)",
    source: "NATIONAL_INVENTORY_BG",
    version: 1,
    year: 2024,
    status: "published",
    licence:
      "Official Bulgarian government report submitted to the UNFCCC. Re-use terms for commercial software not yet confirmed: cite ExEA as source.",
    attribution:
      "Executive Environment Agency (ExEA), Bulgaria's National Inventory Document, April 2026. Volumetric energy content: Directive (EU) 2018/2001, Annex III.",
    citations: {
      [C.t23]: nid(
        "Table 23, Default emission factors for CO2 for different fuels, t/TJ, p. 71-72",
      ),
      [C.t26]: nid(
        "Table 26, Country-specific EFs incl. oxidation factor for CO2 for solid fuels, t/TJ, row 2024, p. 74",
      ),
      [C.t27]: nid(
        "Table 27, Country-specific carbon contents and EFs for CO2 for gaseous fuels, t/TJ, row 2024, p. 75 (oxidation factor 1)",
      ),
      [C.t28_29]: nid(
        "Table 28 (CH4) and Table 29 (N2O), emission factors for different fuels, kg/TJ, column Commercial / Institutional, p. 75-77",
      ),
      [C.t30]: nid(
        "Table 30, Selected net calorific values for 2024, MJ/kg (solid fuels: Industry column; natural gas MJ/m3 at 20 °C), p. 78-79",
      ),
      [C.gcv]: nid(
        "Section 3.3.8.4.1, p. 78: gaseous fuels reported as gross calorific values, multiplied by 90% to obtain the NCV (IEA Energy Statistics Manual, Table A3.12)",
      ),
      [C.t84]: nid(
        "Table 84, Implied emission factors of CO2, N2O and CH4 by fuel types (gasoline, diesel), row 2024, p. 131",
      ),
      [C.t85]: nid(
        "Table 85, Implied emission factors of CO2, N2O and CH4 by fuel types (LPG, CNG), row 2024, p. 131",
      ),
      [C.red2]: {
        title:
          "Directive (EU) 2018/2001 on the promotion of the use of energy from renewable sources (RED II)",
        publisher: "European Parliament and Council of the EU",
        url: "https://eur-lex.europa.eu/eli/dir/2018/2001",
        location:
          "Annex III, Energy content of fuels, energy content by volume (lower calorific value, MJ/l)",
        edition: "OJ L 328, 21.12.2018",
        retrievedOn: "2026-12-12",
      },
      [C.ipccNcv]: {
        title: "2006 IPCC Guidelines, Volume 2 Energy, Chapter 1 Introduction",
        publisher: "IPCC / IGES",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_1_Ch1_Introduction.pdf",
        location:
          "Table 1.2, Default net calorific values (NCVs), TJ/Gg (used where Table 30 gives none)",
        edition: "2006",
        retrievedOn: "2026-12-12",
      },
    },
    notes:
      "Road fuels use Bulgaria's implied emission factors for 2024. Litres are converted with the EU's legal energy content per litre (RED II Annex III), which is given to two significant figures.",
  },
  factors: [
    // Road vehicles (Tables 84-85, implied factors 2024; NCV from Table 30).
    {
      kind: "fuel",
      key: "fuel.diesel",
      region: "BG",
      ncvTjPerGg: "42.027",
      ncvMjPerLitre: "36",
      co2KgPerTj: "74930",
      ch4KgPerTj: "2.45",
      n2oKgPerTj: "4.82",
      carbon: "fossil",
      cite: { ncv: C.t30, co2: C.t84, ch4n2o: C.t84, volume: C.red2 },
    },
    {
      kind: "fuel",
      key: "fuel.petrol",
      region: "BG",
      ncvTjPerGg: "42.906",
      ncvMjPerLitre: "32",
      co2KgPerTj: "71850",
      ch4KgPerTj: "11.25",
      n2oKgPerTj: "1.33",
      carbon: "fossil",
      cite: { ncv: C.t30, co2: C.t84, ch4n2o: C.t84, volume: C.red2 },
    },
    {
      kind: "fuel",
      key: "fuel.lpg_vehicle",
      region: "BG",
      ncvTjPerGg: "46.000",
      co2KgPerTj: "65730",
      ch4KgPerTj: "10.69",
      n2oKgPerTj: "2.20",
      carbon: "fossil",
      cite: { ncv: C.t30, co2: C.t85, ch4n2o: C.t85 },
      notes: "Litres not supported yet: RED II Annex III has no fossil LPG row.",
    },
    {
      kind: "fuel",
      key: "fuel.cng_vehicle",
      region: "BG",
      ncvTjPerGg: "48.0",
      co2KgPerTj: "56120",
      ch4KgPerTj: "29.54",
      n2oKgPerTj: "1.57",
      carbon: "fossil",
      cite: { ncv: C.ipccNcv, co2: C.t85, ch4n2o: C.t85 },
      notes: "NCV per kg from IPCC 2006 (Table 30 gives natural gas per m3 only).",
    },
    // Heating and other stationary use.
    heat(
      "heat.natural_gas",
      {
        ncvTjPerGg: null,
        ncvMjPerM3: "35.026",
        ncvShareOfGcv: "0.9",
        co2KgPerTj: "55913.0",
        ch4KgPerTj: "5",
        n2oKgPerTj: "0.1",
      },
      { ncv: C.t30, co2: C.t27, volume: C.t30, gcv: C.gcv },
      "m3 at 20 °C and 101.325 kPa, the conditions Bulgarian gas companies report in. Gross kWh (as billed) x 0.9 = net kWh.",
    ),
    heat(
      "heat.gas_oil",
      {
        ncvTjPerGg: "42.027",
        ncvMjPerLitre: "36",
        co2KgPerTj: "74100",
        ch4KgPerTj: "10",
        n2oKgPerTj: "0.6",
      },
      { ncv: C.t30, co2: C.t23, volume: C.red2 },
      "Gas/Diesel oil used for heating. Litres use the RED II diesel energy content.",
    ),
    heat(
      "heat.residual_fuel_oil",
      { ncvTjPerGg: "40.000", co2KgPerTj: "77400", ch4KgPerTj: "10", n2oKgPerTj: "0.6" },
      { ncv: C.t30, co2: C.t23 },
    ),
    heat(
      "heat.lpg",
      { ncvTjPerGg: "46.000", co2KgPerTj: "63100", ch4KgPerTj: "5", n2oKgPerTj: "0.1" },
      { ncv: C.t30, co2: C.t23 },
    ),
    heat(
      "heat.kerosene",
      { ncvTjPerGg: "43.8", co2KgPerTj: "71900", ch4KgPerTj: "10", n2oKgPerTj: "0.6" },
      { ncv: C.ipccNcv, co2: C.t23 },
      "Other kerosene. NCV from IPCC 2006 (Table 30 lists jet kerosene only).",
    ),
    heat(
      "heat.lignite",
      { ncvTjPerGg: "7.020", co2KgPerTj: "99853.0", ch4KgPerTj: "10", n2oKgPerTj: "1.5" },
      { ncv: C.t30, co2: C.t26 },
      "Bulgarian lignite: far lower energy content than the IPCC default (7.020 vs 11.9 MJ/kg).",
    ),
    heat(
      "heat.bituminous_coal",
      { ncvTjPerGg: "23.098", co2KgPerTj: "91574.1", ch4KgPerTj: "10", n2oKgPerTj: "1.5" },
      { ncv: C.t30, co2: C.t26 },
      "Other bituminous coal.",
    ),
    heat(
      "heat.anthracite",
      { ncvTjPerGg: "28.215", co2KgPerTj: "97681.2", ch4KgPerTj: "10", n2oKgPerTj: "1.5" },
      { ncv: C.t30, co2: C.t26 },
    ),
    heat(
      "heat.brown_coal_briquettes",
      { ncvTjPerGg: "10.623", co2KgPerTj: "97500", ch4KgPerTj: "10", n2oKgPerTj: "1.5" },
      { ncv: C.t30, co2: C.t23 },
      "BKB and patent fuel. Table 30 gives this NCV in the public electricity and heat column only.",
    ),
    heat(
      "heat.coke",
      { ncvTjPerGg: "28.500", co2KgPerTj: "107000", ch4KgPerTj: "10", n2oKgPerTj: "1.5" },
      { ncv: C.t30, co2: C.t23 },
      "Coke oven / gas coke.",
    ),
    {
      kind: "fuel",
      key: "heat.wood",
      region: "BG",
      ncvTjPerGg: "15.6",
      co2KgPerTj: "112000",
      ch4KgPerTj: "300",
      n2oKgPerTj: "4",
      carbon: "biogenic",
      cite: { ncv: C.ipccNcv, co2: C.t23, ch4n2o: C.t28_29 },
      notes:
        "Wood / wood waste. CO2 is biogenic and reported apart from Scope 1; CH4 and N2O count. NCV from IPCC 2006.",
    },
  ],
};
