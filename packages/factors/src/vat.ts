// Bulgarian VAT (ДДС) included in payments, by ESG category. A VAT-registered company gets the
// VAT back, so its spend-based emissions use the amount without VAT (emissions-calculation skill:
// spend in basic prices). Only categories whose rate is clear are listed; any other category
// keeps the full amount, which can only overstate the estimate, never understate it.
// Rates: Закон за данък върху добавената стойност (ЗДДС), чл. 66 (20 % standard, 9 % hotel
// accommodation); financial and insurance services are exempt (ЗДДС, глава четвърта).
// TODO.md: an accountant reviews this table.
import Decimal from "decimal.js";
import type { Citation } from "./types";

/** Id recorded on calculation runs that used this table. A change gets a new id. */
export const BG_VAT_TABLE_ID = "bg-vat-zdds-v1";

export const BG_VAT_CITATION: Citation = Object.freeze({
  title: "Закон за данък върху добавената стойност (ЗДДС), чл. 66 Данъчни ставки",
  publisher: "Republic of Bulgaria (summary: Наръчник по ЗДДС, фиш VI.1)",
  url: "https://kik-info.com/danatsi/naruchnik-zdds/v/2025/FISH-VI.1.php",
  location: "Fish VI.1 Приложими данъчни ставки: 20 % standard, 9 % hotel accommodation",
  edition: "2025 handbook edition",
  retrievedOn: "2026-12-12",
});

/** VAT rate in percent included in a payment of this category, when the rate is clear. */
export const BG_VAT_RATE: Readonly<Record<string, string>> = Object.freeze({
  "services.it_cloud": "20",
  "services.telecom": "20",
  "services.professional": "20",
  "goods.office": "20",
  "goods.it_hardware": "20",
  "goods.food_catering": "20",
  "goods.raw_materials": "20",
  "capital.vehicles": "20",
  "capital.machinery": "20",
  "waste.services": "20",
  "water.supply": "20",
  "freight.road": "20",
  "travel.taxi_rideshare": "20",
  "travel.rail_bus": "20",
  "travel.hotel": "9",
  insurance_finance: "0",
  // Not listed: travel.air (international flights are zero-rated, domestic ones are not) and
  // rent.premises (renting premises is exempt unless the landlord opts to charge VAT).
});

/** The amount without VAT, or the amount itself when the rate is unknown. */
export function withoutVat(
  amountEur: Decimal.Value,
  category: string,
): { amountEur: Decimal; vatRate: string | null } {
  const rate = BG_VAT_RATE[category];
  if (rate === undefined) return { amountEur: new Decimal(amountEur), vatRate: null };
  return {
    amountEur: new Decimal(amountEur).dividedBy(new Decimal(rate).dividedBy(100).plus(1)),
    vatRate: rate,
  };
}
