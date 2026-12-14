// Market-based Scope 2: residual mix from the Association of Issuing Bodies (AIB).
// Used when an organisation has no supplier-specific factor and no guarantees of origin.
import type { FactorSet } from "../types";

const AIB = "aib.residual-mix.2025";

export const AIB_RESIDUAL_MIX_2025_V1: FactorSet = {
  meta: {
    id: "aib-residual-mix-2025-v1",
    name: "AIB European Residual Mixes 2025",
    source: "AIB",
    version: 1,
    year: 2025,
    status: "published",
    licence:
      "Publicly published by the AIB. Re-use terms for commercial software not yet confirmed: cite the AIB as source.",
    attribution: "Association of Issuing Bodies (AIB), European Residual Mixes 2025, version 1.0.",
    citations: {
      [AIB]: {
        title: "European Residual Mixes 2025",
        publisher: "Association of Issuing Bodies (AIB)",
        url: "https://www.aib-net.org/sites/default/files/assets/eecs/Residual%20Mix/AIB_2025_Residual_Mix_Final%20Results_%2026052026.pdf",
        location: "Table 2, Residual mix, row BG, p. 7",
        edition: "Version 1.0, 26 May 2026",
        retrievedOn: "2026-12-12",
      },
    },
    notes:
      "AIB publishes carbon dioxide only (gCO2/kWh), not CO2e. The calculation must label market-based results accordingly.",
  },
  factors: [
    {
      kind: "electricity",
      key: "electricity.residual_mix",
      region: "BG",
      gramsPerKwh: "371.81",
      gas: "co2",
      basis: "supplied",
      includesGridLosses: false,
      estimate: false,
      cite: AIB,
      notes: "BG residual mix: nuclear 43.12%, fossil 35.74%, renewable 21.14%.",
    },
  ],
};
