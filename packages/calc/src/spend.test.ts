import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { calculateRun, type TransactionInput } from "./engine";

const tx = (over: Partial<TransactionInput> & { id: string }): TransactionInput => ({
  category: "services.it_cloud",
  amountEur: "120",
  bookedAt: "2024-03-15",
  direction: "out",
  excluded: false,
  ...over,
});

// Hand-calculated: 120 EUR with 20 % VAT -> 100 EUR; 2024 -> 2019 prices with BG HICP
// 104.99 / 137.63; x 0.198805 kg/EUR (EXIOBASE 3.8.2, Computer and related services, BG).
const IT_NET_KG = new Decimal(100).times("104.99").dividedBy("137.63").times("0.198805");

describe("spend-based Scope 3", () => {
  it("takes VAT out, brings the amount to 2019 prices and applies the factor", () => {
    const { lines, totals, factorSets } = calculateRun({
      region: "BG",
      activities: [],
      transactions: [tx({ id: "t1" })],
      vatRegistered: true,
    });
    expect(lines).toHaveLength(1);
    const line = lines[0]!;
    expect(line).toMatchObject({
      sourceType: "transaction",
      scope: 3,
      s3Category: 1,
      method: "spend",
      qualityTier: 4,
      vatRate: "20",
      priceYear: 2019,
      factorId: "exiobase-3.8.2-2019-v1:exiobase:p72:BG",
      matchStep: "country",
      bookedMonth: "2024-03-01",
    });
    expect(line.kgCo2e.toFixed(9)).toBe(IT_NET_KG.toFixed(9));
    expect(totals.scope3Kg.equals(line.kgCo2e)).toBe(true);
    expect(totals.totalKg.equals(line.kgCo2e)).toBe(true);
    expect(factorSets.map((s) => s.id)).toEqual([
      "bg-vat-zdds-v1",
      "eurostat-hicp-aind-2026-02",
      "exiobase-3.8.2-2019-v1",
    ]);
  });

  it("keeps VAT in for a company that is not VAT-registered", () => {
    const { lines, factorSets } = calculateRun({
      region: "BG",
      activities: [],
      transactions: [tx({ id: "t1" })],
    });
    expect(lines[0]!.kgCo2e.toFixed(9)).toBe(IT_NET_KG.times("1.2").toFixed(9));
    expect(factorSets.map((s) => s.id)).not.toContain("bg-vat-zdds-v1");
  });

  it("flags what it cannot count, with the reason, and skips what never counts", () => {
    const { lines, unfactored } = calculateRun({
      region: "BG",
      activities: [],
      transactions: [
        tx({ id: "fuel", category: "fuel.diesel" }),
        tx({ id: "power", category: "electricity.grid" }),
        tx({ id: "none", category: null }),
        tx({ id: "unknown", category: "unknown" }),
        tx({ id: "usd", amountEur: null }),
        tx({ id: "raw", category: "goods.raw_materials" }),
        tx({ id: "salary", category: "excluded.payroll" }),
        tx({ id: "income", direction: "in", category: "excluded.income" }),
        tx({ id: "marked", excluded: true }),
      ],
    });
    expect(lines).toHaveLength(0);
    expect(unfactored.map((u) => [u.sourceId, u.reason])).toEqual([
      ["fuel", "needs_quantity"],
      ["power", "needs_quantity"],
      ["none", "uncategorised"],
      ["unknown", "uncategorised"],
      ["usd", "no_eur_amount"],
      ["raw", "unfactored"],
    ]);
  });

  it("counts a payment once when its quantity is known", () => {
    const { lines, unfactored } = calculateRun({
      region: "BG",
      activities: [
        {
          id: "a1",
          category: "fuel.diesel",
          quantity: "100",
          unit: "l",
          periodFrom: "2025-01-10",
          periodTo: "2025-01-10",
          transactionId: "t-fuel",
        },
      ],
      transactions: [tx({ id: "t-fuel", category: "fuel.diesel", bookedAt: "2025-01-10" })],
    });
    expect(lines.map((l) => [l.sourceId, l.method])).toEqual([["a1", "activity"]]);
    expect(unfactored).toHaveLength(0);
  });

  it("falls back to the EU factor for a company outside Bulgaria's data", () => {
    const { lines } = calculateRun({
      region: "EU27",
      activities: [],
      transactions: [tx({ id: "t1", bookedAt: "2019-06-01" })],
    });
    expect(lines[0]).toMatchObject({ matchStep: "eu_default" });
    expect(lines[0]!.kgCo2e.toString()).toBe(new Decimal(120).times("0.132862").toString());
  });

  it("scales linearly with the amount", () => {
    const run = (amount: string) =>
      calculateRun({
        region: "BG",
        activities: [],
        transactions: [tx({ id: "t", amountEur: amount, category: "travel.hotel" })],
        vatRegistered: true,
      }).totals.scope3Kg;
    expect(run("327").toFixed(12)).toBe(run("109").times(3).toFixed(12));
  });
});
