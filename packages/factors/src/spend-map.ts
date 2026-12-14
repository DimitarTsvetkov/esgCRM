// Which spend-based factor each ESG category uses (Scope 3 only). Fuel, energy and refrigerant
// categories have no entry on purpose: spending on them says too little about the amount burnt,
// so the engine asks for the quantity instead. Categories without a fitting product
// (raw materials, waste services) also have none and show as "no factor" (TODO.md).
const SPEND_FACTOR: Readonly<Record<string, string>> = Object.freeze({
  "travel.air": "exiobase:p62", // Air transport services
  "travel.rail_bus": "exiobase:p60.2", // Other land transportation services (buses dominate)
  "travel.taxi_rideshare": "exiobase:p60.2",
  "travel.hotel": "exiobase:p55", // Hotel and restaurant services
  "freight.road": "exiobase:p60.2",
  "services.it_cloud": "exiobase:p72", // Computer and related services
  "services.telecom": "exiobase:p64", // Post and telecommunication services
  "services.professional": "exiobase:p74", // Other business services
  "goods.office": "exiobase:p21.2", // Paper and paper products
  "goods.it_hardware": "exiobase:p30", // Office machinery and computers
  "goods.food_catering": "exiobase:p55",
  "capital.vehicles": "exiobase:p34", // Motor vehicles, trailers and semi-trailers
  "capital.machinery": "exiobase:p29", // Machinery and equipment n.e.c.
  "water.supply": "exiobase:p41", // Collected and purified water, distribution
  "rent.premises": "exiobase:p70", // Real estate services
  insurance_finance: "exiobase:p65", // Financial intermediation services
});

export function spendFactorKey(categoryCode: string): string | undefined {
  return SPEND_FACTOR[categoryCode];
}

export const SPEND_FACTOR_MAP = SPEND_FACTOR;
