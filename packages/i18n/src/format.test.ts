import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatEmissions,
  formatEnergy,
  formatMoney,
  formatNumber,
  formatPercent,
  isLocale,
} from "./format";
import { localized } from "./localized";

// Intl uses no-break spaces as separators; normalise them so expectations stay readable.
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("formatNumber", () => {
  it("uses spaces and a decimal comma in Bulgarian", () => {
    expect(plain(formatNumber("1234567.89", "bg"))).toBe("1 234 567,89");
  });
  it("uses commas and a decimal point in English", () => {
    expect(formatNumber("1234567.89", "en")).toBe("1,234,567.89");
  });
  it("groups four-digit numbers in Bulgarian too", () => {
    expect(plain(formatNumber("1234", "bg"))).toBe("1 234");
  });
  it("keeps precision for values beyond floating point", () => {
    expect(formatNumber("12345678901234567.25", "en")).toBe("12,345,678,901,234,567.25");
  });
});

describe("formatMoney", () => {
  it("formats euros per locale", () => {
    expect(plain(formatMoney("1234.5", "bg"))).toBe("1 234,50 €");
    expect(formatMoney("1234.5", "en")).toBe("€1,234.50");
  });
});

describe("formatPercent", () => {
  it("formats ratios per locale", () => {
    expect(plain(formatPercent("0.125", "bg"))).toBe("12,5 %");
    expect(formatPercent("0.125", "en")).toBe("12.5%");
  });
});

describe("formatEmissions", () => {
  it("converts kilograms to tonnes by default", () => {
    expect(plain(formatEmissions("12400", "bg"))).toBe("12,4 т CO₂e");
    expect(plain(formatEmissions("12400", "en"))).toBe("12.4 tCO₂e");
  });
  it("can show kilograms", () => {
    expect(plain(formatEmissions("850.25", "en", { unit: "kg" }))).toBe("850.3 kg CO₂e");
  });
  it("handles exponent input without floating point", () => {
    expect(plain(formatEmissions("1.24e4", "en"))).toBe("12.4 tCO₂e");
  });
});

describe("formatEnergy", () => {
  it("switches to MWh from 1 000 kWh", () => {
    expect(plain(formatEnergy("48200", "bg"))).toBe("48,2 MWh");
    expect(plain(formatEnergy("950", "en"))).toBe("950 kWh");
  });
});

describe("formatDate", () => {
  it("formats Bulgarian dates", () => {
    expect(formatDate("2026-12-12", "bg")).toBe("12.12.2026");
    expect(plain(formatDate("2026-12-12", "bg", "long"))).toBe("12 декември 2026 г.");
  });
  it("formats English dates", () => {
    expect(formatDate("2026-12-12", "en", "long")).toBe("12 Dec 2026");
  });
  it("rejects invalid dates", () => {
    expect(() => formatDate("not a date", "en")).toThrow(RangeError);
  });
});

describe("helpers", () => {
  it("recognises supported locales", () => {
    expect(isLocale("bg")).toBe(true);
    expect(isLocale("de")).toBe(false);
  });
  it("picks localised labels", () => {
    const row = { name_bg: "Гориво", name_en: "Fuel" };
    expect(localized(row, "bg")).toBe("Гориво");
    expect(localized(row, "en")).toBe("Fuel");
  });
});

describe("formatDateTime", () => {
  it("shows Sofia time in both languages", async () => {
    const { formatDateTime } = await import("./format");
    expect(formatDateTime("2026-12-12T12:05:00Z", "bg")).toBe("12.12.2026, 14:05");
    expect(formatDateTime("2026-07-01T21:30:00Z", "en")).toBe("02/07/2026, 00:30");
  });
});
