import { describe, expect, it } from "vitest";
import {
  ACTION_LIBRARY,
  Decimal,
  estimateFor,
  suggestActions,
  suggestedReductionPct,
  targetPath,
  targetProgress,
} from "./index";

describe("action library", () => {
  it("has unique keys in the stored-key format", () => {
    const keys = ACTION_LIBRARY.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^[a-z_]{2,40}$/u);
  });

  it("estimates from the matching categories only", () => {
    const by = { "fuel.diesel": "10000", "fuel.petrol": "2000", "electricity.grid": "5000" };
    expect(estimateFor("eco_driving", by)?.toString()).toBe("600");
    expect(estimateFor("led_retrofit", by)?.toString()).toBe("500");
    expect(estimateFor("heat_pump", by)).toBeNull();
    expect(estimateFor("remote_work", by)).toBeNull();
    expect(estimateFor("unknown", by)).toBeNull();
  });

  it("ranks suggestions by saving and keeps no-estimate entries last", () => {
    const by = { "fuel.diesel": "10000", "electricity.grid": "5000" };
    const s = suggestActions(by, new Set(["green_tariff"]));
    expect(s[0]?.action.key).toBe("ev_hybrid");
    expect(s.at(-1)?.action.key).toBe("remote_work");
    expect(s.some((x) => x.action.key === "green_tariff")).toBe(false);
    expect(s.some((x) => x.action.key === "heat_pump")).toBe(false);
  });
});

describe("target path", () => {
  it("suggests 4.2% a year, capped", () => {
    expect(suggestedReductionPct(2024, 2030)).toBe(25.2);
    expect(suggestedReductionPct(2020, 2030)).toBe(42);
    expect(suggestedReductionPct(2020, 2050)).toBe(90);
    expect(suggestedReductionPct(2024, 2024)).toBe(0);
  });

  it("draws a straight line from base to target", () => {
    const p = targetPath(2024, "1000", 2028, 40);
    expect(p.map((x) => x.year)).toEqual([2024, 2025, 2026, 2027, 2028]);
    expect(p.map((x) => x.targetKg.toString())).toEqual(["1000", "900", "800", "700", "600"]);
  });

  it("measures progress against the planned cut", () => {
    expect(targetProgress("1000", 40, "800")?.toString()).toBe("0.5");
    expect(targetProgress("1000", 40, "1100")?.toString()).toBe("-0.25");
    expect(targetProgress("0", 40, "0")).toBeNull();
    expect(new Decimal(1).toString()).toBe("1");
  });
});
