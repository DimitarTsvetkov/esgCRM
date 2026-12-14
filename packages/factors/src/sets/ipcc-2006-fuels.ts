// IPCC 2006 Guidelines default factors for fuel combustion.
// Bulgaria's national inventory (ExEA, National Inventory Document 2026, Table 23) uses these
// IPCC 2006 defaults for fuels without a country-specific value, so they are the right EU/BG
// baseline. Country-specific Bulgarian values (NID Tables 24-30) will be added as a separate,
// higher-priority set once read from the document.
//
// Every value below is copied as printed. Do not edit a published set: add a new version.
import type { FactorSet, FuelFactor } from "../types";

const CH1 = "ipcc2006.v2.ch1";
const CH3 = "ipcc2006.v2.ch3";

function stationary(
  key: string,
  ncvTjPerGg: string,
  co2KgPerTj: string,
  notes: string,
  carbon: "fossil" | "biogenic" = "fossil",
): FuelFactor {
  return {
    kind: "fuel",
    key,
    region: "EU27",
    ncvTjPerGg,
    co2KgPerTj,
    ch4KgPerTj: null,
    n2oKgPerTj: null,
    carbon,
    cite: { ncv: `${CH1}.t1.2`, co2: `${CH1}.t1.4` },
    notes,
  };
}

function road(
  key: string,
  ncvTjPerGg: string,
  co2KgPerTj: string,
  ch4KgPerTj: string,
  n2oKgPerTj: string,
  notes: string,
): FuelFactor {
  return {
    kind: "fuel",
    key,
    region: "EU27",
    ncvTjPerGg,
    co2KgPerTj,
    ch4KgPerTj,
    n2oKgPerTj,
    carbon: "fossil",
    cite: { ncv: `${CH1}.t1.2`, co2: `${CH3}.t3.2.1`, ch4n2o: `${CH3}.t3.2.2` },
    notes,
  };
}

const PARTIAL =
  "CH4 and N2O not included yet: the stationary combustion table (IPCC 2006 Vol. 2 Ch. 2) could not be read and verified. They add well under 1% for fossil fuels.";

export const IPCC_2006_FUELS_V1: FactorSet = {
  meta: {
    id: "ipcc-2006-fuels-v1",
    name: "IPCC 2006 default fuel combustion factors",
    source: "IPCC",
    version: 1,
    // IPCC defaults are not year-specific. 2006 is the publication year; the lookup treats this
    // set as valid for every activity year (see lookup.ts).
    year: 2006,
    status: "published",
    licence:
      "Public IPCC methodology report. Re-use terms for commercial software not yet confirmed: cite the IPCC as source.",
    attribution:
      "IPCC 2006, 2006 IPCC Guidelines for National Greenhouse Gas Inventories, Volume 2: Energy. IGES, Japan.",
    citations: {
      [`${CH1}.t1.2`]: {
        title: "2006 IPCC Guidelines, Volume 2 Energy, Chapter 1 Introduction",
        publisher: "IPCC / IGES",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_1_Ch1_Introduction.pdf",
        location: "Table 1.2, Default net calorific values (NCVs), TJ/Gg",
        edition: "2006",
        retrievedOn: "2026-12-12",
      },
      [`${CH1}.t1.4`]: {
        title: "2006 IPCC Guidelines, Volume 2 Energy, Chapter 1 Introduction",
        publisher: "IPCC / IGES",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_1_Ch1_Introduction.pdf",
        location: "Table 1.4, Default CO2 emission factors for combustion, kg/TJ",
        edition: "2006",
        retrievedOn: "2026-12-12",
      },
      [`${CH3}.t3.2.1`]: {
        title: "2006 IPCC Guidelines, Volume 2 Energy, Chapter 3 Mobile Combustion",
        publisher: "IPCC / IGES",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_3_Ch3_Mobile_Combustion.pdf",
        location: "Table 3.2.1, Road transport default CO2 emission factors, kg/TJ",
        edition: "2006, corrected June 2010 and June 2019",
        retrievedOn: "2026-12-12",
      },
      [`${CH3}.t3.2.2`]: {
        title: "2006 IPCC Guidelines, Volume 2 Energy, Chapter 3 Mobile Combustion",
        publisher: "IPCC / IGES",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_3_Ch3_Mobile_Combustion.pdf",
        location: "Table 3.2.2, Road transport N2O and CH4 default emission factors, kg/TJ",
        edition: "2006, corrected June 2010 and June 2019",
        retrievedOn: "2026-12-12",
      },
    },
    notes:
      "Energy-based factors (per kg of fuel and per kWh net). Per-litre factors need fuel densities, which will come from the Bulgarian national inventory.",
  },
  factors: [
    // Road vehicles: full CO2, CH4, N2O.
    road("fuel.diesel", "43.0", "74100", "3.9", "3.9", "Gas/Diesel oil, road transport."),
    road(
      "fuel.petrol",
      "44.3",
      "69300",
      "3.8",
      "5.7",
      "Motor gasoline, road transport. CH4/N2O row: low mileage light duty vehicles, vintage 1995 or later.",
    ),
    road("fuel.lpg_vehicle", "47.3", "63100", "62", "0.2", "LPG, road transport."),
    road("fuel.cng_vehicle", "48.0", "56100", "92", "3", "Compressed natural gas, road transport."),
    // Heating and other stationary use: CO2 only for now.
    stationary("heat.natural_gas", "48.0", "56100", PARTIAL),
    stationary("heat.gas_oil", "43.0", "74100", `Gas/Diesel oil used for heating. ${PARTIAL}`),
    stationary("heat.residual_fuel_oil", "40.4", "77400", PARTIAL),
    stationary("heat.lpg", "47.3", "63100", PARTIAL),
    stationary("heat.kerosene", "43.8", "71900", `Other kerosene. ${PARTIAL}`),
    stationary("heat.lignite", "11.9", "101000", PARTIAL),
    stationary("heat.bituminous_coal", "25.8", "94600", `Other bituminous coal. ${PARTIAL}`),
    stationary("heat.anthracite", "26.7", "98300", PARTIAL),
    stationary("heat.brown_coal_briquettes", "20.7", "97500", PARTIAL),
    stationary("heat.coke", "28.2", "107000", `Coke oven coke and lignite coke. ${PARTIAL}`),
    stationary(
      "heat.wood",
      "15.6",
      "112000",
      `Wood/wood waste. Biogenic CO2: reported separately, not in Scope 1. ${PARTIAL}`,
      "biogenic",
    ),
  ],
};
