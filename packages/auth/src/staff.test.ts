import { describe, expect, it } from "vitest";
import { canStaff, isPlatformRole, PLATFORM_ROLES } from "./staff";

describe("platform staff", () => {
  it("keeps the data steward away from customers", () => {
    expect(canStaff("data_steward", "orgs.view")).toBe(false);
    expect(canStaff("data_steward", "access.request")).toBe(false);
  });

  it("lets support agents ask for access but not suspend or break glass", () => {
    expect(canStaff("support_agent", "access.request")).toBe(true);
    expect(canStaff("support_agent", "orgs.suspend")).toBe(false);
    expect(canStaff("support_agent", "breakGlass.request")).toBe(false);
  });

  it("gives read-only support the list but no changes", () => {
    expect(canStaff("support_readonly", "orgs.view")).toBe(true);
    expect(canStaff("support_readonly", "orgs.note")).toBe(false);
    expect(canStaff("support_readonly", "access.request")).toBe(false);
  });

  it("lets only platform owners manage staff", () => {
    expect(PLATFORM_ROLES.filter((r) => canStaff(r, "staff.manage"))).toEqual(["platform_owner"]);
    expect(canStaff(null, "orgs.view")).toBe(false);
    expect(isPlatformRole("owner")).toBe(false);
  });
});
