// Pure rules of the report sign-off (step 2.9, docs/plan/10): what the reports pages show and
// allow, given the latest approval request and the report content as it would be issued now.
// The database enforces the same rules (functions request/decide/withdraw_report_approval and
// issue_report); this module only decides what to offer.
import { can, type Role } from "@esg/auth";
import { canonicalJson } from "@esg/factors";

export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "withdrawn", "used"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export interface ApprovalRow {
  id: string;
  status: ApprovalStatus;
  content: unknown;
  note: string | null;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}

/**
 * none: nothing to show (no request, or the last one was withdrawn or already used).
 * changed: the data changed after the request was made, so it no longer covers the report.
 */
export type ApprovalState = "none" | "pending" | "approved" | "rejected" | "changed";

export interface ApprovalView {
  state: ApprovalState;
  /** Whether the user may send the current content for approval. */
  canRequest: boolean;
  /** Whether the user may approve or send back the pending request. */
  canDecide: boolean;
  /** Whether the user may withdraw the open request. */
  canWithdraw: boolean;
  /** Whether issuing is allowed as far as approval goes. */
  issueAllowed: boolean;
  /** True when the user made the pending request (they cannot approve their own). */
  ownRequest: boolean;
}

/** The report content without its issue block, as stored with an approval request. */
export function approvalContent(snapshot: object): Record<string, unknown> {
  // Through JSON, as the database will see it: Dates become strings, undefined disappears.
  const copy = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
  delete copy.issue;
  return copy;
}

export function sameContent(a: unknown, b: unknown): boolean {
  return a != null && b != null && canonicalJson(a) === canonicalJson(b);
}

export function approvalView(input: {
  required: boolean;
  /** The content as it would be issued now; null when the report is not ready. */
  current: Record<string, unknown> | null;
  latest: ApprovalRow | null;
  userId: string;
  role: Role | null | undefined;
}): ApprovalView {
  const { required, current, latest, userId, role } = input;
  const openStatus =
    latest?.status === "pending" || latest?.status === "approved" ? latest.status : null;
  let state: ApprovalState = "none";
  if (latest && openStatus) state = sameContent(latest.content, current) ? openStatus : "changed";
  else if (latest?.status === "rejected") state = "rejected";

  const ownRequest = latest?.requestedBy === userId;
  return {
    state,
    canRequest:
      required &&
      current != null &&
      can(role, "reports.requestApproval") &&
      (state === "none" || state === "rejected" || state === "changed"),
    canDecide: state === "pending" && !ownRequest && can(role, "reports.approve"),
    canWithdraw:
      (state === "pending" || state === "approved" || state === "changed") &&
      (ownRequest || can(role, "org.update")),
    issueAllowed: !required || state === "approved",
    ownRequest: state === "pending" && ownRequest,
  };
}
