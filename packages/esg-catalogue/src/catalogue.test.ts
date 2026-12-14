import { describe, expect, it } from "vitest";
import { buildCatalogueJson } from "../scripts/build";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { catalogueSchema, getDatapoint, VS_2026 } from "./index";

describe("catalogue", () => {
  it("is valid and the JSON matches the YAML source", () => {
    expect(() => catalogueSchema.parse(VS_2026)).not.toThrow();
    const json = readFileSync(fileURLToPath(new URL("./vs-2026.json", import.meta.url)), "utf8");
    expect(json).toBe(buildCatalogueJson());
  });

  it("covers disclosures B1 to B11 of the Basic Module in order", () => {
    expect(VS_2026.sections.map((s) => s.code)).toEqual([
      "B1",
      "B2",
      "B3",
      "B4",
      "B5",
      "B6",
      "B7",
      "B8",
      "B9",
      "B10",
      "B11",
    ]);
  });

  it("asks for Scope 1 and location-based Scope 2 only, never market-based or offsets", () => {
    const b3 = VS_2026.sections.find((s) => s.code === "B3")!.datapoints.map((d) => d.code);
    expect(b3).toEqual(["B3.energy", "B3.scope1_t", "B3.scope2_location_t"]);
  });

  it("marks the 10-employee relief where Annex I gives it (B3, B6, B7)", () => {
    const voluntary = VS_2026.sections
      .flatMap((s) => s.datapoints)
      .filter((d) => d.smallVoluntary)
      .map((d) => d.code.split(".")[0]);
    expect([...new Set(voluntary)]).toEqual(["B3", "B6", "B7"]);
  });

  it("never offers anything that reads as a certificate or label claim", () => {
    const text = JSON.stringify(VS_2026).toLowerCase();
    for (const word of ["certified", "carbon neutral", "green passport", "eco-friendly"]) {
      expect(text).not.toContain(word);
    }
  });

  it("finds datapoints by code", () => {
    expect(getDatapoint("B9.accidents")?.type).toBe("integer");
    expect(getDatapoint("B12.x")).toBeUndefined();
  });
});
