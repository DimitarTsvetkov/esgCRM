// ESG transaction categories (taxonomy v1), from the starter taxonomy in the
// transaction-categorization skill. Each code says which GHG Protocol scope its spending
// belongs to and, for Scope 3, the category number (1 purchased goods and services,
// 2 capital goods, 4 upstream transport, 5 waste, 6 business travel, 8 upstream leased assets).
// The same rows are stored in the esg_categories table (migration 0008); a test keeps them equal.
// Factor keys are added with the calculation engine v1 (step 1.4).

// v2 (step 1.5): fuel.cng_vehicle and heat.other_fuels, so every quantity has a category.
export const TAXONOMY_VERSION = 2;

export interface EsgCategory {
  code: string;
  nameEn: string;
  nameBg: string;
  /** GHG scope, or null when the spending is not counted (salaries, taxes, income...). */
  scope: 1 | 2 | 3 | null;
  /** Scope 3 category number (GHG Protocol), only for scope 3. */
  s3Category: number | null;
  /** Excluded from the footprint, with this code as the reason. */
  excluded: boolean;
  /** Taxonomy version that added the category. Categories are never removed or renamed. */
  since: number;
}

const c = (
  code: string,
  nameEn: string,
  nameBg: string,
  scope: 1 | 2 | 3 | null,
  s3Category: number | null = null,
  since = 1,
): EsgCategory => ({
  code,
  nameEn,
  nameBg,
  scope,
  s3Category,
  excluded: code.startsWith("excluded."),
  since,
});

export const CATEGORIES: readonly EsgCategory[] = [
  c("fuel.diesel", "Diesel fuel", "Дизелово гориво", 1),
  c("fuel.petrol", "Petrol", "Бензин", 1),
  c("fuel.lpg_vehicle", "LPG (vehicles)", "Автогаз (пропан-бутан)", 1),
  c("heat.natural_gas", "Natural gas", "Природен газ", 1),
  c("refrigerant", "Refrigerant refill", "Хладилен агент", 1),
  c("electricity.grid", "Electricity", "Електроенергия", 2),
  c("heat.district", "District heating", "Топлоенергия (парно)", 2),
  c("travel.air", "Flights", "Самолетни билети", 3, 6),
  c("travel.rail_bus", "Rail and bus", "Влак и автобус", 3, 6),
  c("travel.taxi_rideshare", "Taxi and ride-hailing", "Такси", 3, 6),
  c("travel.hotel", "Hotels", "Хотели", 3, 6),
  c("freight.road", "Road freight and courier", "Транспорт и куриерски услуги", 3, 4),
  c("services.it_cloud", "IT and cloud services", "ИТ и облачни услуги", 3, 1),
  c("services.telecom", "Telecom", "Телекомуникации", 3, 1),
  c("services.professional", "Professional services", "Професионални услуги", 3, 1),
  c("goods.office", "Office supplies", "Офис консумативи", 3, 1),
  c("goods.it_hardware", "IT hardware", "Компютърна техника", 3, 2),
  c("goods.food_catering", "Food and catering", "Храна и кетъринг", 3, 1),
  c("goods.raw_materials", "Raw materials", "Суровини и материали", 3, 1),
  c("capital.vehicles", "Vehicle purchase or lease", "Закупуване или лизинг на МПС", 3, 2),
  c("capital.machinery", "Machinery", "Машини и оборудване", 3, 2),
  c("waste.services", "Waste services", "Услуги по отпадъци", 3, 5),
  c("water.supply", "Water supply", "Водоснабдяване", 3, 1),
  c("rent.premises", "Rent", "Наем", 3, 8),
  c("insurance_finance", "Insurance and bank fees", "Застраховки и банкови такси", 3, 1),
  c("excluded.payroll", "Salaries", "Заплати", null),
  c("excluded.tax", "Taxes and social security", "Данъци и осигуровки", null),
  c("excluded.transfer", "Internal transfer", "Вътрешен превод", null),
  c("excluded.loan", "Loan repayments", "Погасяване на кредит", null),
  c("excluded.income", "Income and refunds", "Постъпления и възстановени суми", null),
  c("unknown", "Unknown", "Неизвестно", null),
  // v2: added at the end so existing sort orders stay as they are.
  c("fuel.cng_vehicle", "CNG (vehicles)", "Метан (CNG) за автомобили", 1, null, 2),
  c(
    "heat.other_fuels",
    "Other heating fuels (oil, LPG, coal, wood)",
    "Други горива за отопление (нафта, пропан-бутан, въглища, дърва)",
    1,
    null,
    2,
  ),
];

export const CATEGORY_CODES = CATEGORIES.map((x) => x.code);

const BY_CODE = new Map(CATEGORIES.map((x) => [x.code, x]));

export function getCategory(code: string | null | undefined): EsgCategory | undefined {
  return code ? BY_CODE.get(code) : undefined;
}

export function categoryName(code: string | null | undefined, locale: "bg" | "en"): string {
  const cat = getCategory(code);
  if (!cat) return "—";
  return locale === "bg" ? cat.nameBg : cat.nameEn;
}
