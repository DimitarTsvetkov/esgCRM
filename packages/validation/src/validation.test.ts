import { describe, expect, it } from "vitest";
import { validateEik } from "./eik";
import { getNace, isSelectableNace, NACE_ITEMS, naceLabel, searchNace } from "./nace";
import { suggestSizeBand } from "./size-band";

describe("validateEik", () => {
  // Published samples: python-stdnum (175074752) and mirovit/eik-validator tests.
  it.each(["203445228", "202322728", "835014925", "202342638", "175074752"])(
    "accepts company ЕИК %s",
    (eik) => expect(validateEik(eik)).toEqual({ valid: true, eik, kind: "company" }),
  );

  it("accepts a branch ЕИК (13 digits)", () => {
    expect(validateEik("1213961230342")).toEqual({
      valid: true,
      eik: "1213961230342",
      kind: "branch",
    });
  });

  it("strips spaces and a BG prefix", () => {
    expect(validateEik("BG 175 074 752")).toMatchObject({ valid: true, eik: "175074752" });
  });

  it.each([
    ["175074751", "checksum"],
    ["000111222", "checksum"],
    ["0001112223333", "checksum"],
    ["12345", "format"],
    ["1231231231", "format"],
    ["12312300o", "format"],
  ])("rejects %s (%s)", (eik, reason) => {
    expect(validateEik(eik)).toEqual({ valid: false, reason });
  });
});

describe("suggestSizeBand (Recommendation 2003/361/EC)", () => {
  it.each([
    [{ headcount: 9, turnoverEur: "2000000" }, "micro"],
    [{ headcount: 10, turnoverEur: "500000" }, "small"],
    [{ headcount: 5, turnoverEur: "2000000.01" }, "small"],
    [{ headcount: 49, turnoverEur: "10000000" }, "small"],
    [{ headcount: 18 }, "small"],
    [{ headcount: 249, turnoverEur: "50000000" }, "medium"],
    [{ headcount: 250 }, "large"],
    [{ turnoverEur: "60000000" }, "large"],
  ] as const)("%o → %s", (input, band) => {
    expect(suggestSizeBand(input)).toBe(band);
  });

  it("gives no suggestion without data", () => {
    expect(suggestSizeBand({})).toBeNull();
  });
});

describe("NACE Rev. 2.1", () => {
  it("has the full classification: 22 sections, 87 divisions, 651 classes", () => {
    const count = (level: number) => NACE_ITEMS.filter((i) => i.level === level).length;
    expect([count(1), count(2), count(4)]).toEqual([22, 87, 651]);
  });

  it("finds by code and by words", () => {
    expect(searchNace("49.41", "en")[0]?.en).toBe("Freight transport by road");
    expect(searchNace("freight road", "en").map((i) => i.code)).toContain("49.41");
  });

  it("only lets companies pick divisions or classes", () => {
    expect(isSelectableNace("49.41")).toBe(true);
    expect(isSelectableNace("49")).toBe(true);
    expect(isSelectableNace("49.4")).toBe(false);
    expect(isSelectableNace("H")).toBe(false);
    expect(isSelectableNace("99.99")).toBe(false);
  });

  it("falls back to English until Bulgarian headings are loaded", () => {
    const item = getNace("49.41")!;
    expect(naceLabel(item, "bg")).toBe("Freight transport by road");
    expect(naceLabel(getNace("H")!, "en")).toBe("Transportation and storage");
  });
});
