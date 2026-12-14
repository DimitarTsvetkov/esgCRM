import "server-only";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface StaffOrgRow {
  id: string;
  legal_name: string;
  eik: string | null;
  type: string;
  created_at: string;
  suspended_at: string | null;
  members: number;
  plan: string | null;
  status: string | null;
  last_import_at: string | null;
}

export async function listOrganizations(supabase: Supabase, search: string | null) {
  const { data, error } = await supabase.rpc("staff_list_organizations", { search });
  if (error) throw error;
  return ((data ?? []) as StaffOrgRow[]).map((r) => ({ ...r, members: Number(r.members) }));
}

export interface AccessEntry {
  id: string;
  kind: "consent" | "break_glass";
  status: "requested" | "active" | "declined" | "ended";
  reason: string;
  staff: string | null;
  staffUserId: string;
  requestedAt: string;
  decidedBy: string | null;
  expiresAt: string | null;
  endedAt: string | null;
}

export interface StaffOverview {
  org: {
    id: string;
    legalName: string;
    eik: string | null;
    type: string;
    createdAt: string;
    suspendedAt: string | null;
    suspendedReason: string | null;
    requireApproval: boolean;
  };
  subscription: {
    plan: string;
    status: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
  } | null;
  members: Array<{
    userId: string;
    name: string | null;
    email: string;
    role: string;
    status: string;
    since: string;
  }>;
  invitations: Array<{ email: string; role: string; expiresAt: string }>;
  imports: Array<{
    fileName: string;
    status: string;
    rowsTotal: number;
    rowsImported: number;
    rowsError: number;
    createdAt: string;
  }>;
  notes: Array<{ body: string; author: string | null; createdAt: string }>;
  access: AccessEntry[];
}

/** Account facts of one company for support. Every call is written to the staff log. */
export async function loadOverview(
  supabase: Supabase,
  orgId: string,
): Promise<StaffOverview | null> {
  const { data, error } = await supabase.rpc("staff_org_overview", { org: orgId });
  if (error) return null;
  return data as StaffOverview;
}

export async function listStaff(supabase: Supabase) {
  const { data } = await supabase.rpc("staff_members");
  return (data ?? []) as Array<{
    user_id: string;
    email: string;
    name: string | null;
    role: string;
    granted_at: string;
  }>;
}

export async function loadStaffLog(supabase: Supabase) {
  const { data } = await supabase.rpc("staff_log_entries", { max_rows: 200 });
  return (data ?? []) as Array<{
    id: string;
    created_at: string;
    actor: string | null;
    action: string;
    organization_id: string | null;
    organization: string | null;
    details: Record<string, unknown>;
  }>;
}

/** Whether open access has run out: the database stores "active" until someone ends it. */
export function accessState(a: Pick<AccessEntry, "status" | "expiresAt">, now = new Date()) {
  if (a.status === "active" && a.expiresAt && new Date(a.expiresAt) <= now) return "ended";
  return a.status;
}
