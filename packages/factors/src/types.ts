// Shared types for emission factor sets.
// All numeric values are decimal strings, never JS numbers, so no value is rounded on the way in.

/** ISO 3166-1 alpha-2 country code, or "EU27" for an EU-wide default. */
export type Region = "BG" | "EU27";

export type GwpBasis = "AR5" | "AR6";

/** GWP basis a source used when it already sums gases into CO2e. */
export type SourceGwpBasis = GwpBasis | "AR4";

export type FactorSource = "IPCC" | "EEA" | "AIB" | "NATIONAL_INVENTORY_BG" | "DESNZ" | "EXIOBASE";

export type FactorSetStatus = "draft" | "published" | "retired";

/** Where a figure was read, precisely enough that anyone can find it again. */
export interface Citation {
  title: string;
  publisher: string;
  url: string;
  /** Table, figure or sheet name, with page when the source has pages. */
  location: string;
  /** Edition, version or publication date as the source states it. */
  edition: string;
  /** Date we read the value (ISO date). */
  retrievedOn: string;
}

export interface FactorSetMeta {
  /** Stable id, never reused. A correction gets a new id and version. */
  id: string;
  name: string;
  source: FactorSource;
  version: number;
  /** The year the factors describe (activity year they best fit). */
  year: number;
  status: FactorSetStatus;
  licence: string;
  attribution: string;
  citations: Readonly<Record<string, Citation>>;
  notes?: string;
}

/**
 * A fuel combustion factor as printed in the source: net calorific value and emission factors per
 * terajoule of energy (net calorific basis). Per-unit factors are derived from these in code.
 */
export interface FuelFactor {
  kind: "fuel";
  key: string;
  region: Region;
  /** Net calorific value, TJ/Gg (equal to MJ/kg). null when the source gives no mass basis. */
  ncvTjPerGg: string | null;
  /** Net energy per litre, MJ/l, for fuels bought by volume. */
  ncvMjPerLitre?: string;
  /** Net energy per cubic metre, MJ/m3, for gas bought by volume (state the reference conditions). */
  ncvMjPerM3?: string;
  /** Net calorific value as a share of gross, for gas billed in gross kWh. */
  ncvShareOfGcv?: string;
  co2KgPerTj: string;
  /** null when the source we use does not give it; the factor then reports itself as partial. */
  ch4KgPerTj: string | null;
  n2oKgPerTj: string | null;
  /** fossil or biogenic carbon. Biogenic CO2 is reported apart from Scope 1. */
  carbon: "fossil" | "biogenic";
  /** Keys into the set's citations for each value. */
  cite: { ncv?: string; co2: string; ch4n2o?: string; volume?: string; gcv?: string };
  notes?: string;
}

/** Electricity factor in grams per kWh, as printed. */
export interface ElectricityFactor {
  kind: "electricity";
  key: "electricity.grid.location" | "electricity.residual_mix";
  region: Region;
  gramsPerKwh: string;
  /** What the gram figure counts: all greenhouse gases (CO2e) or carbon dioxide only. */
  gas: "co2e" | "co2";
  /** What the kWh is: generated, or supplied/consumed. */
  basis: "gross_generation" | "supplied";
  includesGridLosses: boolean;
  estimate: boolean;
  cite: string;
  notes?: string;
}

/**
 * Spend-based factor from an environmentally extended input-output table: kg CO2e for one euro
 * of a product, cradle to gate (the whole supply chain). Prices are in euros of `priceYear`,
 * so spending from another year is first brought to that year's prices with the HICP.
 */
export interface SpendFactor {
  kind: "spend";
  /** Source product, for example "exiobase:p72" (computer and related services). */
  key: string;
  region: Region;
  kgCo2ePerEur: string;
  priceYear: number;
  /** Basic prices: without taxes on products and without trade and transport margins. */
  priceBasis: "basic";
  /** The GWP basis used to add up the gases. */
  gwp: SourceGwpBasis;
  cite: string;
  notes?: string;
}

export type Factor = FuelFactor | ElectricityFactor | SpendFactor;

export interface FactorSet {
  meta: FactorSetMeta;
  factors: ReadonlyArray<Factor>;
}
