import { describe, expect, it } from "vitest";
import { approvalContent, approvalView, sameContent, type ApprovalRow } from "./approvals-core";

const content = {
  kind: "esg_passport",
  period: { from: "2025-01-01" },
  totals: { totalKg: "1.000" },
};
const row = (over: Partial<ApprovalRow> = {}): ApprovalRow => ({
  id: "a1",
  status: "pending",
  content,
  note: null,
  requestedBy: "op",
  requestedAt: "2026-12-13T10:00:00Z",
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  ...over,
});

describe("approvalContent", () => {
  it("drops the issue block and serialises dates", () => {
    const c = approvalContent({ kind: "x", issue: { verifyCode: "A" }, at: new Date(0) });
    expect(c).toEqual({ kind: "x", at: "1970-01-01T00:00:00.000Z" });
  });

  it("compares regardless of key order", () => {
    expect(sameContent({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameContent(null, { a: 1 })).toBe(false);
  });
});

describe("approvalView", () => {
  const base = { required: true, current: content, userId: "op", role: "operator" as const };

  it("lets an operator ask but not approve or issue", () => {
    const v = approvalView({ ...base, latest: null });
    expect(v).toMatchObject({
      state: "none",
      canRequest: true,
      canDecide: false,
      issueAllowed: false,
    });
  });

  it("lets another approver decide a pending request, never the requester", () => {
    const own = approvalView({ ...base, latest: row() });
    expect(own).toMatchObject({
      state: "pending",
      canDecide: false,
      canWithdraw: true,
      ownRequest: true,
    });
    const other = approvalView({ ...base, userId: "ap", role: "approver", latest: row() });
    expect(other).toMatchObject({ canDecide: true, canWithdraw: false, ownRequest: false });
    const ownAdmin = approvalView({ ...base, role: "admin", latest: row() });
    expect(ownAdmin.canDecide).toBe(false);
  });

  it("allows issuing only while the approved content still matches", () => {
    const ok = approvalView({ ...base, role: "approver", latest: row({ status: "approved" }) });
    expect(ok).toMatchObject({ state: "approved", issueAllowed: true, canRequest: false });
    const changed = approvalView({
      ...base,
      current: { ...content, totals: { totalKg: "2.000" } },
      latest: row({ status: "approved" }),
    });
    expect(changed).toMatchObject({ state: "changed", issueAllowed: false, canRequest: true });
  });

  it("treats used and withdrawn requests as none, and shows a sent-back one", () => {
    expect(approvalView({ ...base, latest: row({ status: "used" }) }).state).toBe("none");
    expect(approvalView({ ...base, latest: row({ status: "withdrawn" }) }).state).toBe("none");
    const back = approvalView({ ...base, latest: row({ status: "rejected" }) });
    expect(back).toMatchObject({ state: "rejected", canRequest: true, issueAllowed: false });
  });

  it("needs nothing when the company does not require approval", () => {
    const v = approvalView({ ...base, required: false, latest: null });
    expect(v).toMatchObject({ canRequest: false, issueAllowed: true });
  });

  it("does not offer a request when the report is not ready or for contributors", () => {
    expect(approvalView({ ...base, current: null, latest: null }).canRequest).toBe(false);
    expect(approvalView({ ...base, role: "contributor", latest: null }).canRequest).toBe(false);
  });
});
