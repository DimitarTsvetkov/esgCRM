// Our own team's roles (docs/plan/10 §2), kept apart from tenant roles. The database enforces the
// same rules in the staff_* functions (packages/db/migrations/0039_platform_staff_rls.sql).
// No staff role reads a customer's data by itself: support access needs the customer's consent,
// break-glass a second staff approval.

export const PLATFORM_ROLES = [
  "platform_owner",
  "platform_admin",
  "support_agent",
  "data_steward",
  "support_readonly",
] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const STAFF_ACTIONS = [
  "orgs.view",
  "orgs.note",
  "orgs.suspend",
  "access.request",
  "breakGlass.request",
  "breakGlass.approve",
  "staff.view",
  "staff.manage",
  "log.view",
  "feedback.view",
  "feedback.handle",
] as const;
export type StaffAction = (typeof STAFF_ACTIONS)[number];

const STAFF_MATRIX: Record<StaffAction, readonly PlatformRole[]> = {
  // Company list and account facts (people, plan, import status): no ESG data.
  "orgs.view": ["platform_owner", "platform_admin", "support_agent", "support_readonly"],
  "orgs.note": ["platform_owner", "platform_admin", "support_agent"],
  // A suspended company is read-only for its members.
  "orgs.suspend": ["platform_owner", "platform_admin"],
  // Asking the customer for time-limited read access (15, 30 or 60 minutes).
  "access.request": ["platform_owner", "platform_admin", "support_agent"],
  "breakGlass.request": ["platform_owner", "platform_admin"],
  // Never one's own request (checked in the database).
  "breakGlass.approve": ["platform_owner", "platform_admin"],
  "staff.view": ["platform_owner", "platform_admin"],
  "staff.manage": ["platform_owner"],
  "log.view": ["platform_owner", "platform_admin"],
  // Pilot feedback (step 2.11): what customers write to us, not their ESG data.
  "feedback.view": ["platform_owner", "platform_admin", "support_agent", "support_readonly"],
  "feedback.handle": ["platform_owner", "platform_admin", "support_agent"],
};

export function canStaff(role: PlatformRole | null | undefined, action: StaffAction): boolean {
  return role != null && STAFF_MATRIX[action].includes(role);
}

export function isPlatformRole(value: unknown): value is PlatformRole {
  return typeof value === "string" && (PLATFORM_ROLES as readonly string[]).includes(value);
}

/** How long a customer may allow support access, in minutes. */
export const SUPPORT_MINUTES = [15, 30, 60] as const;
