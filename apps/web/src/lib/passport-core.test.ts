import { snapshotHash } from "@esg/pdf";
import { describe, expect, it } from "vitest";
import type { Dashboard } from "./dashboard";
import { summariseLines } from "./dashboard-core";
import { buildPassportSnapshot, preflight, type PassportOrg } from "./passport-core";

const org: PassportOrg = {
  legal_name: "Примерна Логистика ЕООД",
  eik: "131468980",
  nace_code: "49.41",
  country: "BG",
  employees_fte: null,
  headcount: 12,
  revenue_eur: "850000",
};

const line = (code: string, kg: string, extra: object = {}) => ({
  category_code: code,
  scope: 3,
  method: "spend",
  scope2_method: null,
  spend_eur: "100",
  kg_co2e: kg,
  unfactored_reason: null,
  booked_month: "2025-04-01",
  ...extra,
});

function dashboard(lines: ReturnType<typeof line>[]): Dashboard {
  return {
    run: {
      id: "00000000-0000-4000-8000-000000000001",
      year: 2025,
      createdAt: "2026-12-12T21:10:00Z",
      scope1: 0,
      scope2Location: 0,
      scope2Market: 0,
      scope3: 60,
      total: 60,
      engineVersion: "calc-v1",
      factorSets: [
        { id: "exiobase-3.8.2-2019-v1", version: 1 },
        { id: "eurostat-hicp-aind-2026-02", version: 1 },
      ],
    },
    previous: null,
    years: [2025],
    summary: summariseLines(lines),
    intensity: { perEmployee: 5, perMillionEur: 70.588235 },
  };
}

const issue = {
  verifyCode: "7K3M-Q9TX-4HDE",
  version: 1,
  issuedAt: new Date("2026-12-13T08:00:00Z"),
  validUntil: "2027-12-13",
};

describe("preflight", () => {
  it("needs a calculation, a UIC and 95% of spending counted", () => {
    const ok = dashboard([line("services.it_cloud", "10")]);
    expect(preflight(ok, org).every((c) => c.ok)).toBe(true);
    expect(preflight(null, org).find((c) => c.key === "calculation")?.ok).toBe(false);
    expect(preflight(ok, { ...org, eik: " " }).find((c) => c.key === "eik")?.ok).toBe(false);
    const gaps = dashboard([
      line("services.it_cloud", "10"),
      line("fuel.diesel", "0", {
        kg_co2e: null,
        unfactored_reason: "needs_quantity",
        spend_eur: "6",
      }),
    ]);
    expect(preflight(gaps, org).find((c) => c.key === "coverage")?.ok).toBe(false);
  });
});

describe("buildPassportSnapshot", () => {
  it("freezes figures as strings, folds small categories and names its sources", () => {
    const codes = [
      "services.it_cloud",
      "goods.food_catering",
      "rent.premises",
      "travel.hotel",
      "insurance_finance",
      "services.professional",
    ];
    const s = buildPassportSnapshot(
      dashboard(codes.map((c, i) => line(c, String(20 - i)))),
      org,
      issue,
    );
    expect(s.totals.totalKg).toBe("60.000");
    expect(s.topCategories).toHaveLength(5);
    expect(s.topCategories[4]).toMatchObject({
      code: null,
      nameBg: "Други",
      nameEn: "Other",
      kg: "31.000",
    });
    expect(s.company.employees).toBe("12");
    expect(s.calculation.factorSets.map((f) => f.source)).toEqual(["Eurostat", "EXIOBASE"]);
    expect(s.issue.issuedAt).toBe("2026-12-13T08:00:00.000Z");
    // Same input, same fingerprint.
    const again = buildPassportSnapshot(
      dashboard(codes.map((c, i) => line(c, String(20 - i)))),
      org,
      issue,
    );
    expect(snapshotHash(again)).toBe(snapshotHash(s));
  });
});
