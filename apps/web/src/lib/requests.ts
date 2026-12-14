import "server-only";
import type { createClient } from "./supabase/server";
import {
  FILTER_STATUSES,
  readSubmission,
  type RequestFilter,
  type RequestStatus,
  type RequestTemplate,
  type Submission,
} from "./requests-core";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface RequestRow {
  id: string;
  requesterName: string;
  accountId: string;
  recipientOrgId: string | null;
  template: RequestTemplate;
  reportingYear: number;
  message: string | null;
  dueDate: string | null;
  status: RequestStatus;
  token: string;
  sharedReportId: string | null;
  submission: Submission | null;
  responseNote: string | null;
  createdBy: string | null;
  openedAt: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const COLUMNS =
  "id, requester_name, recipient_account_id, recipient_org_id, template, reporting_year, message, due_date, status, token, shared_report_id, submission, response_note, created_by, opened_at, submitted_at, decided_at, created_at, updated_at";

function toRow(r: Record<string, unknown>): RequestRow {
  return {
    id: r.id as string,
    requesterName: r.requester_name as string,
    accountId: r.recipient_account_id as string,
    recipientOrgId: (r.recipient_org_id as string | null) ?? null,
    template: r.template as RequestTemplate,
    reportingYear: Number(r.reporting_year),
    message: (r.message as string | null) ?? null,
    dueDate: (r.due_date as string | null) ?? null,
    status: r.status as RequestStatus,
    token: r.token as string,
    sharedReportId: (r.shared_report_id as string | null) ?? null,
    submission: readSubmission(r.submission),
    responseNote: (r.response_note as string | null) ?? null,
    createdBy: (r.created_by as string | null) ?? null,
    openedAt: (r.opened_at as string | null) ?? null,
    submittedAt: (r.submitted_at as string | null) ?? null,
    decidedAt: (r.decided_at as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

const MAX = 500;

/** Requests a bank or partner sent, newest first; optionally for one company or filter group. */
export async function listSentRequests(
  supabase: Supabase,
  org: string,
  opts: { accountId?: string; filter?: RequestFilter } = {},
): Promise<RequestRow[]> {
  let q = supabase
    .from("data_requests")
    .select(COLUMNS)
    .eq("requester_org_id", org)
    .order("created_at", { ascending: false })
    .limit(MAX);
  if (opts.accountId) q = q.eq("recipient_account_id", opts.accountId);
  const statuses = opts.filter ? FILTER_STATUSES[opts.filter] : null;
  if (statuses) q = q.in("status", [...statuses]);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(toRow);
}

/** Only the statuses of all sent requests, for the counts on the filter tabs. */
export async function sentStatuses(supabase: Supabase, org: string): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("data_requests")
      .select("status")
      .eq("requester_org_id", org)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []).map((r) => r.status as string));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Requests in a company's inbox, newest first. */
export async function listInbox(supabase: Supabase, org: string): Promise<RequestRow[]> {
  const { data, error } = await supabase
    .from("data_requests")
    .select(COLUMNS)
    .eq("recipient_org_id", org)
    .order("created_at", { ascending: false })
    .limit(MAX);
  if (error) throw error;
  return (data ?? []).map(toRow);
}

export async function loadRequest(supabase: Supabase, id: string): Promise<RequestRow | null> {
  const { data } = await supabase.from("data_requests").select(COLUMNS).eq("id", id).maybeSingle();
  return data ? toRow(data) : null;
}

/** How many requests wait for the company's answer (for the inbox menu). */
export async function openInboxCount(supabase: Supabase, org: string): Promise<number> {
  const { count } = await supabase
    .from("data_requests")
    .select("id", { count: "exact", head: true })
    .eq("recipient_org_id", org)
    .in("status", ["sent", "opened", "in_progress", "rejected"]);
  return count ?? 0;
}

/** Company names for CRM account ids (requester side). */
export async function accountNames(
  supabase: Supabase,
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data } = await supabase.from("crm_accounts").select("id, name").in("id", unique);
  return new Map((data ?? []).map((r) => [r.id as string, r.name as string]));
}
