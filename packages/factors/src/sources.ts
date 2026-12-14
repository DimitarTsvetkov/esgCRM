// Where each factor set comes from, how often the publisher updates it, and which edition we hold.
// `pnpm factors:due` (and a monthly CI job) uses this to say when a new edition should be out,
// so yearly updates are never forgotten. See UPDATING.md for the update procedure.

export interface SourceInfo {
  id: string;
  name: string;
  publisher: string;
  /** Page that lists new editions. */
  homepage: string;
  /** The exact document our current set was read from. */
  currentDocument: string;
  cadence: "annual" | "rare";
  /** For annual sources: month (1-12) a new edition is normally out. */
  expectedMonth?: number;
  /** Edition we hold, as the publisher names it. */
  currentEdition: string;
  /** Calendar year the current edition was published. */
  currentEditionYear: number;
  /** Factor sets built from this source. */
  setIds: ReadonlyArray<string>;
  notes?: string;
}

export const SOURCES: ReadonlyArray<SourceInfo> = [
  {
    id: "bg-nid",
    name: "Bulgaria's National Inventory Document (greenhouse gas inventory)",
    publisher: "Executive Environment Agency (ExEA), Bulgaria",
    homepage: "https://unfccc.int/ghg-inventories-annex-i-parties/2026",
    currentDocument:
      "https://cdn.climatepolicyradar.org/navigator/BGR/2026/bulgaria-national-inventory-report-nir-2026_bc6fa7da85f72b38b323d71da319342f.pdf",
    cadence: "annual",
    expectedMonth: 5,
    currentEdition: "April 2026 (inventory year 2024)",
    currentEditionYear: 2026,
    setIds: ["bg-nid-2026-v1"],
    notes:
      "Submitted by 15 April each year and listed on the UNFCCC page for that year (next: /ghg-inventories-annex-i-parties/2027). Copy also on climate-laws.org. Tables 23-30 (stationary) and 84-85 (road) hold the factors; page numbers change each edition.",
  },
  {
    id: "eea-grid",
    name: "Greenhouse gas emission intensity of electricity generation, country level",
    publisher: "European Environment Agency",
    homepage:
      "https://www.eea.europa.eu/en/analysis/indicators/greenhouse-gas-emission-intensity-of-1",
    currentDocument:
      "https://www.eea.europa.eu/en/analysis/indicators/greenhouse-gas-emission-intensity-of-1/greenhouse-gas-emission-intensity-of-electricity-generation",
    cadence: "annual",
    expectedMonth: 11,
    currentEdition: "Published 14 Oct 2026, modified 09 Nov 2026 (2025 early estimate)",
    currentEditionYear: 2026,
    setIds: ["eea-grid-2024-v1", "eea-grid-2025-v1"],
    notes:
      "Earlier editions stay in the platform: 2024 activity keeps using eea-grid-2024-v1. Each edition's chart page has its own URL.",
  },
  {
    id: "aib-residual-mix",
    name: "European Residual Mixes",
    publisher: "Association of Issuing Bodies (AIB)",
    homepage: "https://www.aib-net.org/facts/european-residual-mix",
    currentDocument:
      "https://www.aib-net.org/sites/default/files/assets/eecs/Residual%20Mix/AIB_2025_Residual_Mix_Final%20Results_%2026052026.pdf",
    cadence: "annual",
    expectedMonth: 6,
    currentEdition: "European Residual Mixes 2025, v1.0, 26 May 2026",
    currentEditionYear: 2026,
    setIds: ["aib-residual-mix-2025-v1"],
  },
  {
    id: "exiobase-3.8.2",
    name: "EXIOBASE 3 multi-regional input-output tables, version 3.8.2",
    publisher: "EXIOBASE consortium (NTNU and partners)",
    homepage: "https://zenodo.org/records/5589597",
    currentDocument: "https://zenodo.org/records/5589597/files/IOT_2019_pxp.zip",
    cadence: "rare",
    currentEdition: "v3.8.2 (October 2021), year 2019",
    currentEditionYear: 2021,
    setIds: ["exiobase-3.8.2-2019-v1"],
    notes:
      "The last openly licensed (CC BY-SA 4.0) version. 3.9 and later (zenodo.org/records/23039074) need a commercial licence from XIO for a paid product. Rebuild with scripts/exiobase/extract.py.",
  },
  {
    id: "ipcc-2006",
    name: "2006 IPCC Guidelines for National Greenhouse Gas Inventories, Volume 2",
    publisher: "IPCC",
    homepage: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/vol2.html",
    currentDocument:
      "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_1_Ch1_Introduction.pdf",
    cadence: "rare",
    currentEdition: "2006 (with later corrigenda)",
    currentEditionYear: 2006,
    setIds: ["ipcc-2006-fuels-v1"],
  },
  {
    id: "red2-annex3",
    name: "Directive (EU) 2018/2001, Annex III: energy content of fuels",
    publisher: "EU (EUR-Lex)",
    homepage: "https://eur-lex.europa.eu/eli/dir/2018/2001",
    currentDocument: "https://eur-lex.europa.eu/eli/dir/2018/2001",
    cadence: "rare",
    currentEdition: "OJ L 328, 21.12.2018",
    currentEditionYear: 2018,
    setIds: ["bg-nid-2026-v1"],
    notes: "Check when the directive is amended (Annex III can change with RED III updates).",
  },
];

export interface DueSource {
  source: SourceInfo;
  /** First date a newer edition is expected (ISO date). */
  expectedFrom: string;
}

/** Annual sources for which a newer edition should already be out on `today` (ISO date). */
export function dueSources(today: string, sources = SOURCES): DueSource[] {
  return sources.flatMap((source) => {
    if (source.cadence !== "annual" || source.expectedMonth === undefined) return [];
    const month = String(source.expectedMonth).padStart(2, "0");
    const expectedFrom = `${source.currentEditionYear + 1}-${month}-01`;
    return today >= expectedFrom ? [{ source, expectedFrom }] : [];
  });
}
