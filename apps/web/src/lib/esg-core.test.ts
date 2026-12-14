import { describe, expect, it } from "vitest";
import { esgHighlights, type EsgAnswer } from "./esg-core";

const done = (value: EsgAnswer["value"]): EsgAnswer => ({ status: "complete", value });
const answers = (entries: Record<string, EsgAnswer>) => new Map(Object.entries(entries));

describe("esgHighlights", () => {
  it("sums energy and waste and works out shares", () => {
    const esg = esgHighlights(
      answers({
        "B3.energy": done([
          { _row: "electricity", renewable_mwh: "0", nonrenewable_mwh: "10", total_mwh: "10" },
          { _row: "fuels", renewable_mwh: "10", nonrenewable_mwh: "30", total_mwh: "40" },
        ]),
        "B7.waste_hazardous_t": done("0.5"),
        "B7.waste_nonhazardous_t": done("2"),
        "B8.by_gender": done([
          { _row: "female", count: "3" },
          { _row: "male", count: "9" },
        ]),
      }),
    );
    expect(esg.environment).toEqual([
      { key: "energyMwh", value: "50", format: "mwh" },
      { key: "renewableShare", value: "20", format: "percent" },
      { key: "wasteT", value: "2.5", format: "t" },
    ]);
    expect(esg.social).toEqual([{ key: "womenShare", value: "25", format: "percent" }]);
  });

  it("uses complete answers only and reads not applicable B11 as none", () => {
    const esg = esgHighlights(
      answers({
        "B1.employees": { status: "draft", value: "12" },
        "B11.convictions": { status: "not_applicable", value: null },
        "B2.topics": done([
          { _row: "climate", policy: true, public: true },
          { _row: "water", practice: true },
          { _row: "conduct", policy: true },
        ]),
        "B1.certifications": done([{ name: "ISO 14001", issuer: "", date: "2025" }]),
      }),
    );
    expect(esg.social).toEqual([]);
    expect(esg.governance).toEqual([
      { key: "policies", value: "2", format: "number" },
      { key: "convictions", value: "0", format: "number" },
    ]);
    expect(esg.policies).toEqual([
      { topic: "climate", public: true },
      { topic: "conduct", public: false },
    ]);
    expect(esg.certifications).toEqual([{ name: "ISO 14001", issuer: null, date: "2025" }]);
  });
});
