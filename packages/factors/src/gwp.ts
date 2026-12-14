// Global warming potentials over 100 years. Static table with citation, as the plan requires.
// Source: IPCC AR6 WG1 (2021) Table 7.15 and AR5 WG1 (2013) Table 8.7, as compiled in
// "IPCC Global Warming Potential Values", GHG Protocol, version 2.0, 7 August 2024:
// https://ghgprotocol.org/sites/default/files/2024-08/Global-Warming-Potential-Values%20%28August%202024%29.pdf
import type { GwpBasis } from "./types";

export interface GwpTable {
  co2: string;
  ch4Fossil: string;
  ch4NonFossil: string;
  n2o: string;
}

export const GWP100: Readonly<Record<GwpBasis, GwpTable>> = Object.freeze({
  AR6: Object.freeze({ co2: "1", ch4Fossil: "29.8", ch4NonFossil: "27.0", n2o: "273" }),
  AR5: Object.freeze({ co2: "1", ch4Fossil: "30", ch4NonFossil: "28", n2o: "265" }),
});

/** The project default (CLAUDE.md / emissions-calculation skill: GWP100 AR6). */
export const DEFAULT_GWP: GwpBasis = "AR6";
