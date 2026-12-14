// Location-based grid factors from the European Environment Agency, 2025 edition.
// A new set (not an edit of eea-grid-2024-v1), so reports for 2024 keep their numbers.
import type { FactorSet } from "../types";

const EEA_COUNTRY = "eea.ghg-intensity-electricity.country.2026";

export const EEA_GRID_2025_V1: FactorSet = {
  meta: {
    id: "eea-grid-2025-v1",
    name: "EEA greenhouse gas intensity of electricity generation, 2025",
    source: "EEA",
    version: 1,
    year: 2025,
    status: "published",
    licence:
      "EEA re-use policy (free re-use with acknowledgement of the source). Confirm before commercial launch.",
    attribution:
      "European Environment Agency, Greenhouse gas emission intensity of electricity generation, country level.",
    citations: {
      [EEA_COUNTRY]: {
        title: "Greenhouse gas emission intensity of electricity generation, country level",
        publisher: "European Environment Agency",
        url: "https://www.eea.europa.eu/en/analysis/indicators/greenhouse-gas-emission-intensity-of-1/greenhouse-gas-emission-intensity-of-electricity-generation",
        location: "Interactive chart, 2025 series (EEA early estimate), gCO2e/kWh",
        edition: "Published 14 Oct 2026, modified 09 Nov 2026",
        retrievedOn: "2026-12-12",
      },
    },
    notes:
      "Values are rounded to whole grams as the chart shows them. Intensity of gross electricity generation; grid losses and imports are not included.",
  },
  factors: [
    {
      kind: "electricity",
      key: "electricity.grid.location",
      region: "BG",
      gramsPerKwh: "195",
      gas: "co2e",
      basis: "gross_generation",
      includesGridLosses: false,
      estimate: true,
      cite: EEA_COUNTRY,
    },
    {
      kind: "electricity",
      key: "electricity.grid.location",
      region: "EU27",
      gramsPerKwh: "178",
      gas: "co2e",
      basis: "gross_generation",
      includesGridLosses: false,
      estimate: true,
      cite: EEA_COUNTRY,
    },
  ],
};
