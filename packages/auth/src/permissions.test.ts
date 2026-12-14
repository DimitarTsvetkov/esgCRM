import { describe, expect, it } from "vitest";
import {
  assignableRoles,
  can,
  canEditSection,
  canManageMember,
  isRole,
  usesCrm,
} from "./permissions";

describe("can", () => {
  it("lets owners and admins invite, but not contributors or viewers", () => {
    expect(can("owner", "members.invite")).toBe(true);
    expect(can("admin", "members.invite")).toBe(true);
    expect(can("contributor", "members.invite")).toBe(false);
    expect(can("viewer", "members.invite")).toBe(false);
  });
  it("lets only owners manage other owners", () => {
    expect(can("owner", "members.manageOwners")).toBe(true);
    expect(can("admin", "members.manageOwners")).toBe(false);
  });
  it("lets contributors edit data but viewers only look", () => {
    expect(can("contributor", "data.edit")).toBe(true);
    expect(can("viewer", "data.edit")).toBe(false);
    expect(can("viewer", "org.view")).toBe(true);
  });
  it("lets only owners and admins delete imported data", () => {
    expect(can("admin", "data.delete")).toBe(true);
    expect(can("contributor", "data.delete")).toBe(false);
    expect(can("admin", "reports.issue")).toBe(true);
    expect(can("contributor", "reports.issue")).toBe(false);
    expect(can("admin", "reports.share")).toBe(true);
    expect(can("operator", "reports.share")).toBe(false);
    expect(can("owner", "billing.manage")).toBe(true);
    expect(can("admin", "billing.manage")).toBe(false);
  });
  it("denies everything without a role", () => {
    expect(can(null, "org.view")).toBe(false);
    expect(can(undefined, "members.view")).toBe(false);
  });
});

describe("member management", () => {
  it("never offers the owner role in invitations", () => {
    expect(assignableRoles("owner")).not.toContain("owner");
    expect(assignableRoles("contributor")).toEqual([]);
  });
  it("protects owners from admins", () => {
    expect(canManageMember("admin", "owner")).toBe(false);
    expect(canManageMember("admin", "viewer")).toBe(true);
    expect(canManageMember("owner", "owner")).toBe(true);
  });
  it("recognises roles", () => {
    expect(isRole("admin")).toBe(true);
    expect(isRole("superuser")).toBe(false);
  });
});

describe("operators and sections", () => {
  it("lets operators do the data work but not manage people, billing or reports", () => {
    expect(can("operator", "data.edit")).toBe(true);
    expect(can("operator", "members.invite")).toBe(false);
    expect(can("operator", "members.manage")).toBe(false);
    expect(can("operator", "billing.manage")).toBe(false);
    expect(can("operator", "reports.issue")).toBe(false);
    expect(can("operator", "audit.view")).toBe(false);
  });
  it("lets owners and admins assign sections and read the audit log", () => {
    expect(can("admin", "sections.assign")).toBe(true);
    expect(can("admin", "audit.view")).toBe(true);
    expect(can("contributor", "sections.assign")).toBe(false);
  });
  it("offers the operator role when inviting", () => {
    expect(assignableRoles("admin")).toEqual([
      "admin",
      "approver",
      "operator",
      "contributor",
      "viewer",
    ]);
  });
  it("limits contributors to their assigned sections", () => {
    expect(canEditSection("contributor", ["categories"], "categories")).toBe(true);
    expect(canEditSection("contributor", ["categories"], "bank_files")).toBe(false);
    expect(canEditSection("contributor", [], "footprint")).toBe(false);
    expect(canEditSection("operator", [], "footprint")).toBe(true);
    expect(canEditSection("owner", [], "bank_files")).toBe(true);
    expect(canEditSection("viewer", ["bank_files"], "bank_files")).toBe(false);
    expect(canEditSection(null, ["bank_files"], "bank_files")).toBe(false);
  });
});

describe("crm", () => {
  it("everyone reads, viewers cannot edit, only owners and admins delete", () => {
    expect(can("viewer", "crm.view")).toBe(true);
    expect(can("viewer", "crm.edit")).toBe(false);
    expect(can("contributor", "crm.edit")).toBe(true);
    expect(can("operator", "crm.delete")).toBe(false);
    expect(can("admin", "crm.delete")).toBe(true);
    expect(can("owner", "requests.share")).toBe(true);
    expect(can("operator", "requests.share")).toBe(false);
    expect(can("contributor", "requests.share")).toBe(false);
    expect(can("admin", "plan.manage")).toBe(true);
    expect(can("operator", "plan.manage")).toBe(false);
  });
  it("SMEs have no CRM", () => {
    expect(usesCrm("sme")).toBe(false);
    expect(usesCrm("partner")).toBe(true);
    expect(usesCrm("bank")).toBe(true);
    expect(usesCrm(null)).toBe(false);
  });
});

describe("approvers", () => {
  it("do the data work and sign off reports, but not people or billing", () => {
    expect(can("approver", "data.edit")).toBe(true);
    expect(canEditSection("approver", [], "questionnaire")).toBe(true);
    expect(can("approver", "reports.issue")).toBe(true);
    expect(can("approver", "reports.approve")).toBe(true);
    expect(can("approver", "reports.requestApproval")).toBe(true);
    expect(can("approver", "members.invite")).toBe(false);
    expect(can("approver", "billing.manage")).toBe(false);
    expect(can("approver", "plan.manage")).toBe(false);
    expect(can("approver", "reports.revoke")).toBe(false);
  });

  it("lets operators ask for sign-off but not give it", () => {
    expect(can("operator", "reports.requestApproval")).toBe(true);
    expect(can("operator", "reports.approve")).toBe(false);
    expect(can("contributor", "reports.requestApproval")).toBe(false);
  });
});
