// Harmonised Index of Consumer Prices (HICP), annual average index, 2015 = 100, all items.
// Used to bring spending to the price year of a spend-based factor set (emissions-calculation
// skill: "deflated to the factor base year (HICP)"). Values copied from the Eurostat API.
// Published editions are immutable like factor sets: a newer download is a new constant.
import Decimal from "decimal.js";
import type { Citation, Region } from "./types";

export interface PriceIndex {
  id: string;
  citation: Citation;
  /** Index value by region and year, as published. */
  values: Readonly<Record<Region, Readonly<Record<number, string>>>>;
}

export const HICP_2026_02: PriceIndex = Object.freeze({
  id: "eurostat-hicp-aind-2026-02",
  citation: Object.freeze({
    title:
      "HICP - annual data (average index and rate of change), all-items (CP00), index 2015=100",
    publisher: "Eurostat",
    url: "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_aind?geo=BG&geo=EU27_2020&coicop=CP00&unit=INX_A_AVG",
    location: "Dataset prc_hicp_aind, unit INX_A_AVG; EU27 = EU27_2020",
    edition: "Updated 2026-02-06",
    retrievedOn: "2026-12-12",
  }),
  values: Object.freeze({
    BG: {
      2010: "96.66",
      2011: "99.94",
      2012: "102.33",
      2013: "102.72",
      2014: "101.08",
      2015: "100.0",
      2016: "98.68",
      2017: "99.85",
      2018: "102.48",
      2019: "104.99",
      2020: "106.27",
      2021: "109.3",
      2022: "123.52",
      2023: "134.15",
      2024: "137.63",
      2025: "142.5",
    },
    EU27: {
      2010: "93.03",
      2011: "95.69",
      2012: "98.19",
      2013: "99.49",
      2014: "99.89",
      2015: "100.0",
      2016: "100.18",
      2017: "101.74",
      2018: "103.57",
      2019: "105.04",
      2020: "105.76",
      2021: "108.82",
      2022: "118.82",
      2023: "126.38",
      2024: "129.67",
      2025: "132.86",
    },
  }),
}) as PriceIndex;

export interface Deflated {
  amountEur: Decimal;
  /** The index year actually used for the spending (the latest published when newer). */
  fromYear: number;
  toYear: number;
  /** True when the spending year is newer than the latest published index year. */
  usedLatestIndex: boolean;
}

/**
 * Brings an amount spent in `year` to prices of `toYear`: amount x HICP(toYear) / HICP(year).
 * Years after the latest published index use the latest one (and say so).
 */
export function toPriceYear(
  amountEur: Decimal.Value,
  year: number,
  toYear: number,
  region: Region,
  index: PriceIndex = HICP_2026_02,
): Deflated {
  const series = index.values[region];
  const years = Object.keys(series).map(Number);
  const latest = Math.max(...years);
  const earliest = Math.min(...years);
  if (!(toYear in series)) throw new Error(`No HICP for ${region} ${toYear}`);
  const from = year > latest ? latest : year;
  if (from < earliest) throw new Error(`No HICP for ${region} ${year}`);
  const ratio = new Decimal(series[toYear]!).dividedBy(series[from]!);
  return {
    amountEur: new Decimal(amountEur).times(ratio),
    fromYear: from,
    toYear,
    usedLatestIndex: year > latest,
  };
}
