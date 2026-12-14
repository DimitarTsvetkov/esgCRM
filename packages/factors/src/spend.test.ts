import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { HICP_2026_02, toPriceYear } from "./hicp";
import { findFactor } from "./lookup";
import { SPEND_FACTOR_MAP, spendFactorKey } from "./spend-map";
import { CATEGORIES } from "./taxonomy";
import { BG_VAT_RATE, withoutVat } from "./vat";

describe("spend-based factors", () => {
  it("has a Bulgarian and an EU factor for every mapped category", () => {
    for (const key of Object.values(SPEND_FACTOR_MAP)) {
      for (const region of ["BG", "EU27"] as const) {
        const r = findFactor({ key, region, year: 2026, unit: "EUR" });
        expect(r.found && r.step, `${key} ${region}`).toBe(
          region === "BG" ? "country" : "eu_default",
        );
      }
    }
  });

  it("maps only Scope 3 categories, and says which Scope 3 ones have no factor", () => {
    for (const code of Object.keys(SPEND_FACTOR_MAP)) {
      expect(CATEGORIES.find((c) => c.code === code)?.scope).toBe(3);
    }
    const unmapped = CATEGORIES.filter((c) => c.scope === 3 && !spendFactorKey(c.code)).map(
      (c) => c.code,
    );
    expect(unmapped).toEqual(["goods.raw_materials", "waste.services"]);
  });

  it("keeps the published 2019 values", () => {
    const r = findFactor({ key: "exiobase:p72", region: "BG", year: 2026, unit: "EUR" });
    expect(r.found && r.factor.kind === "spend" && r.factor.kgCo2ePerEur).toBe("0.198805");
  });
});

describe("HICP", () => {
  it("brings 2024 euros to 2019 prices", () => {
    const d = toPriceYear("137.63", 2024, 2019, "BG");
    expect(d.amountEur.toString()).toBe("104.99");
    expect(d.usedLatestIndex).toBe(false);
  });

  it("uses the latest published year for newer spending, and says so", () => {
    const d = toPriceYear("142.5", 2026, 2019, "BG");
    expect(d.fromYear).toBe(2025);
    expect(d.usedLatestIndex).toBe(true);
    expect(d.amountEur.toString()).toBe("104.99");
  });

  it("has every year from 2010 to 2025 for both regions", () => {
    for (const region of ["BG", "EU27"] as const) {
      for (let y = 2010; y <= 2025; y++) expect(HICP_2026_02.values[region][y]).toBeDefined();
    }
  });
});

describe("VAT", () => {
  it("takes out 20 %, 9 % or nothing", () => {
    expect(withoutVat("120", "services.it_cloud").amountEur.toString()).toBe("100");
    expect(withoutVat("109", "travel.hotel").amountEur.toString()).toBe("100");
    expect(withoutVat("100", "insurance_finance").amountEur.toString()).toBe("100");
    const air = withoutVat("100", "travel.air");
    expect(air.vatRate).toBeNull();
    expect(air.amountEur.equals(new Decimal(100))).toBe(true);
  });

  it("only lists rates for categories that exist", () => {
    for (const code of Object.keys(BG_VAT_RATE)) {
      expect(CATEGORIES.some((c) => c.code === code)).toBe(true);
    }
  });
});
