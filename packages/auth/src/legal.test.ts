import { describe, expect, it } from "vitest";
import { isDraftVersion, LEGAL_VERSIONS, missingAcceptances } from "./legal";

describe("legal acceptances", () => {
  const org = "11111111-1111-4111-8111-111111111111";
  it("asks for terms and privacy when nothing was accepted", () => {
    expect(missingAcceptances([])).toEqual(["terms", "privacy"]);
  });
  it("asks again after a version change", () => {
    expect(
      missingAcceptances([
        { document: "terms", version: "old" },
        { document: "privacy", version: LEGAL_VERSIONS.privacy },
      ]),
    ).toEqual(["terms"]);
  });
  it("asks owners for the DPA of their own company only", () => {
    const accepted = [
      { document: "terms", version: LEGAL_VERSIONS.terms },
      { document: "privacy", version: LEGAL_VERSIONS.privacy },
      { document: "dpa", version: LEGAL_VERSIONS.dpa, organizationId: "other" },
    ];
    expect(missingAcceptances(accepted, { organizationId: org, needsDpa: true })).toEqual(["dpa"]);
    expect(missingAcceptances(accepted, { organizationId: org, needsDpa: false })).toEqual([]);
    expect(
      missingAcceptances(
        [...accepted, { document: "dpa", version: LEGAL_VERSIONS.dpa, organizationId: org }],
        {
          organizationId: org,
          needsDpa: true,
        },
      ),
    ).toEqual([]);
  });
  it("marks drafts", () => {
    expect(isDraftVersion("2026-12-draft")).toBe(true);
    expect(isDraftVersion("2027-01")).toBe(false);
  });
});
