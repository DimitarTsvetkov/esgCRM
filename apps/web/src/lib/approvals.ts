import "server-only";
import type { ApprovalRow, ApprovalStatus } from "./approvals-core";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type ApprovalKind = "esg_passport" | "vsme_basic";

/** A fixed issue block: approval content is built this way, then the block is dropped. */
export const DRAFT_ISSUE = {
  verifyCode: "0000-0000-0000",
  version: 0,
  issuedAt: new Date(0),
  validUntil: "1970-01-01",
};

export async function loadRequireApproval(supabase: Supabase, orgId: string): Promise<boolean> {
  const { data } = await supabase
    .from("organizations")
    .select("require_approval")
    .eq("id", orgId)
    .maybeSingle();
  return data?.require_approval === true;
}

export interface LatestApproval {
  row: ApprovalRow;
  requesterName: string | null;
  deciderName: string | null;
}

/** The newest approval request for one report (kind and year), with who asked and who decided. */
export async function loadLatestApproval(
  supabase: Supabase,
  orgId: string,
  kind: ApprovalKind,
  year: number,
): Promise<LatestApproval | null> {
  const { data } = await supabase
    .from("report_approvals")
    .select(
      "id, status, content, note, requested_by, requested_at, decided_by, decided_at, decision_note",
    )
    .eq("organization_id", orgId)
    .eq("kind", kind)
    .eq("period_from", `${year}-01-01`)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const row: ApprovalRow = {
    id: data.id as string,
    status: data.status as ApprovalStatus,
    content: data.content,
    note: (data.note as string | null) ?? null,
    requestedBy: (data.requested_by as string | null) ?? null,
    requestedAt: data.requested_at as string,
    decidedBy: (data.decided_by as string | null) ?? null,
    decidedAt: (data.decided_at as string | null) ?? null,
    decisionNote: (data.decision_note as string | null) ?? null,
  };
  const ids = [row.requestedBy, row.decidedBy].filter((v): v is string => v != null);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name").in("id", ids)
    : { data: [] };
  const name = new Map(
    (profiles ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? null]),
  );
  return {
    row,
    requesterName: row.requestedBy ? (name.get(row.requestedBy) ?? null) : null,
    deciderName: row.decidedBy ? (name.get(row.decidedBy) ?? null) : null,
  };
}
