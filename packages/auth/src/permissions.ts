// Who can do what, in one place. The database's row-level security enforces the same rules
// (packages/db/migrations); this module lets the UI hide what a user cannot do.
// Keep both in step: a change here needs the matching policy change and test there.

export const ROLES = ["owner", "admin", "approver", "operator", "contributor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  "org.view",
  "org.update",
  "members.view",
  "members.invite",
  "members.manage",
  "members.manageOwners",
  "accessGrants.manage",
  "data.edit",
  "data.delete",
  "reports.issue",
  "reports.share",
  "reports.revoke",
  "reports.approve",
  "reports.requestApproval",
  "billing.manage",
  "sections.assign",
  "audit.view",
  "crm.view",
  "crm.edit",
  "crm.delete",
  "requests.share",
  "plan.manage",
] as const;
export type Action = (typeof ACTIONS)[number];

const MATRIX: Record<Action, readonly Role[]> = {
  "org.view": ["owner", "admin", "approver", "operator", "contributor", "viewer"],
  "org.update": ["owner", "admin"],
  "members.view": ["owner", "admin", "approver", "operator", "contributor", "viewer"],
  "members.invite": ["owner", "admin"],
  "members.manage": ["owner", "admin"],
  "members.manageOwners": ["owner"],
  "accessGrants.manage": ["owner", "admin"],
  // Contributors only in their assigned sections: see canEditSection (RLS: private.section_allowed).
  "data.edit": ["owner", "admin", "approver", "operator", "contributor"],
  // Deleting an import removes its transactions (row-level security: imports_delete).
  "data.delete": ["owner", "admin"],
  // Issuing and withdrawing reports (functions issue_report / revoke_report).
  // With "approval required" on, only after a second person approved (docs/plan/10, step 2.9).
  "reports.issue": ["owner", "admin", "approver"],
  // Withdrawing an issued report (function revoke_report).
  "reports.revoke": ["owner", "admin"],
  // Signing off a report someone else prepared (function decide_report_approval).
  "reports.approve": ["owner", "admin", "approver"],
  // Sending a prepared report for sign-off (function request_report_approval).
  "reports.requestApproval": ["owner", "admin", "approver", "operator"],
  // Sending the passport outside the company by share link.
  "reports.share": ["owner", "admin"],
  // Plan, payment card and invoices (docs/plan/10: billing is owner-only; RLS: invoices_select).
  "billing.manage": ["owner"],
  // Which sections a contributor works in (RLS: section_assignments_insert/delete).
  "sections.assign": ["owner", "admin"],
  // Who changed roles, invitations, sections and grants (RLS: audit_log_select).
  "audit.view": ["owner", "admin"],
  // The CRM of a partner, bank or buyer workspace (RLS: private.crm_access). See usesCrm().
  "crm.view": ["owner", "admin", "approver", "operator", "contributor", "viewer"],
  "crm.edit": ["owner", "admin", "approver", "operator", "contributor"],
  // Deleting a company for good (with its contacts, tasks and notes). Others archive instead.
  "crm.delete": ["owner", "admin"],
  // Sharing the company's data with a bank or partner, or declining a request.
  "requests.share": ["owner", "admin"],
  // Setting or retiring the company's reduction target, and deleting actions from the plan.
  "plan.manage": ["owner", "admin"],
};

/** Workspaces with a CRM: everyone except SMEs, whose own data is the product. */
export function usesCrm(organizationType: string | null | undefined): boolean {
  return organizationType != null && organizationType !== "sme";
}

/** Parts of the data work that a contributor can be given (docs/plan/10, "(A)"). */
export const SECTIONS = [
  "bank_files",
  "categories",
  "quantities",
  "footprint",
  "questionnaire",
  "action_plan",
] as const;
export type Section = (typeof SECTIONS)[number];

export function isSection(value: unknown): value is Section {
  return typeof value === "string" && (SECTIONS as readonly string[]).includes(value);
}

/**
 * Whether a member may change data in `section`. Owners, admins, approvers and operators work in every
 * section; contributors only in the ones assigned to them; viewers in none.
 */
export function canEditSection(
  role: Role | null | undefined,
  assigned: readonly Section[],
  section: Section,
): boolean {
  if (!can(role, "data.edit")) return false;
  if (role === "contributor") return assigned.includes(section);
  return true;
}

export function can(role: Role | null | undefined, action: Action): boolean {
  return role != null && MATRIX[action].includes(role);
}

/** Roles a user with `role` may give to others when inviting or changing members. */
export function assignableRoles(role: Role | null | undefined): Role[] {
  if (can(role, "members.manage"))
    return ["admin", "approver", "operator", "contributor", "viewer"];
  return [];
}

/** Whether `actor` may change or remove a member who currently has `targetRole`. */
export function canManageMember(actor: Role | null | undefined, targetRole: Role): boolean {
  if (targetRole === "owner") return can(actor, "members.manageOwners");
  return can(actor, "members.manage");
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
