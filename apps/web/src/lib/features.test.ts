import { afterEach, describe, expect, it } from "vitest";
import { creatableOrgTypes, partnerWorkspaces } from "./features";

describe("feature switches", () => {
  const saved = process.env.FEATURE_PARTNER_WORKSPACES;
  afterEach(() => {
    if (saved === undefined) delete process.env.FEATURE_PARTNER_WORKSPACES;
    else process.env.FEATURE_PARTNER_WORKSPACES = saved;
  });

  it("keeps bank, buyer and partner workspaces off unless switched on", () => {
    delete process.env.FEATURE_PARTNER_WORKSPACES;
    expect(partnerWorkspaces()).toBe(false);
    expect(creatableOrgTypes()).toEqual(["sme"]);
    process.env.FEATURE_PARTNER_WORKSPACES = "true";
    expect(partnerWorkspaces()).toBe(false);
    process.env.FEATURE_PARTNER_WORKSPACES = "on";
    expect(partnerWorkspaces()).toBe(true);
    expect(creatableOrgTypes()).toEqual(["sme", "partner", "bank", "buyer"]);
  });
});
