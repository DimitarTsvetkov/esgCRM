import "server-only";
import { CRM_PAGE_SIZE, ilikePattern, type CrmFilters } from "./crm-core";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Stage {
  id: string;
  key: string;
  nameBg: string;
  nameEn: string;
  position: number;
  kind: "open" | "closed";
}

export interface Member {
  id: string;
  name: string | null;
}

export interface AccountRow {
  id: string;
  name: string;
  eik: string | null;
  naceCode: string | null;
  sizeBand: string | null;
  city: string | null;
  website: string | null;
  stageId: string | null;
  managerId: string | null;
  tags: string[];
  linkedOrgId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const ACCOUNT_COLUMNS =
  "id, name, eik, nace_code, size_band, city, website, stage_id, relationship_manager_id, tags, linked_org_id, archived_at, created_at, updated_at";

function toAccount(r: Record<string, unknown>): AccountRow {
  return {
    id: r.id as string,
    name: r.name as string,
    eik: (r.eik as string | null) ?? null,
    naceCode: (r.nace_code as string | null) ?? null,
    sizeBand: (r.size_band as string | null) ?? null,
    city: (r.city as string | null) ?? null,
    website: (r.website as string | null) ?? null,
    stageId: (r.stage_id as string | null) ?? null,
    managerId: (r.relationship_manager_id as string | null) ?? null,
    tags: (r.tags as string[] | null) ?? [],
    linkedOrgId: (r.linked_org_id as string | null) ?? null,
    archivedAt: (r.archived_at as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export function stageName(stage: Stage | undefined, locale: string): string | null {
  return stage ? (locale === "bg" ? stage.nameBg : stage.nameEn) : null;
}

export async function loadStages(supabase: Supabase, org: string): Promise<Stage[]> {
  const { data, error } = await supabase
    .from("crm_stages")
    .select("id, key, name_bg, name_en, position, kind")
    .eq("owner_org_id", org)
    .order("position");
  if (error) throw error;
  return (data ?? []).map((s) => ({
    id: s.id as string,
    key: s.key as string,
    nameBg: s.name_bg as string,
    nameEn: s.name_en as string,
    position: s.position as number,
    kind: s.kind as Stage["kind"],
  }));
}

/** Active members of the workspace, for relationship managers and task assignees. */
export async function loadMembers(supabase: Supabase, org: string): Promise<Member[]> {
  const { data: rows, error } = await supabase
    .from("memberships")
    .select("user_id")
    .eq("organization_id", org)
    .eq("status", "active");
  if (error) throw error;
  const ids = (rows ?? []).map((r) => r.user_id as string);
  if (ids.length === 0) return [];
  const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
  const names = new Map(
    (profiles ?? []).map((p) => [p.id as string, p.full_name as string | null]),
  );
  return ids
    .map((id) => ({ id, name: names.get(id) ?? null }))
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "bg"));
}

/** Names of any users (e.g. who did something on the timeline), whether or not still members. */
export async function loadNames(supabase: Supabase, ids: readonly (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => id != null))];
  if (unique.length === 0) return new Map<string, string | null>();
  const { data } = await supabase.from("profiles").select("id, full_name").in("id", unique);
  return new Map((data ?? []).map((p) => [p.id as string, p.full_name as string | null]));
}

/** Every distinct tag in the workspace's companies, for the tag filter. */
export async function loadTags(supabase: Supabase, org: string): Promise<string[]> {
  const tags = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("crm_accounts")
      .select("tags")
      .eq("owner_org_id", org)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) for (const t of (r.tags as string[]) ?? []) tags.add(t);
    if (!data || data.length < 1000) break;
  }
  return [...tags].sort((a, b) => a.localeCompare(b, "bg"));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder's generic type
function applyFilters<Q extends { eq: any; is: any; not: any; contains: any; or: any }>(
  query: Q,
  f: CrmFilters,
): Q {
  let q = query;
  q = f.archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  if (f.stage === "none") q = q.is("stage_id", null);
  else if (f.stage) q = q.eq("stage_id", f.stage);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.manager) q = q.eq("relationship_manager_id", f.manager);
  if (f.q) {
    const p = ilikePattern(f.q);
    q = q.or(`name.ilike.${p},eik.ilike.${p},city.ilike.${p}`);
  }
  return q;
}

function sortColumn(f: CrmFilters): { column: string; ascending: boolean } {
  if (f.sort === "updated") return { column: "updated_at", ascending: false };
  if (f.sort === "created") return { column: "created_at", ascending: false };
  return { column: "name", ascending: true };
}

/** One page of companies, and how many match in total. */
export async function listAccounts(supabase: Supabase, org: string, f: CrmFilters) {
  const { column, ascending } = sortColumn(f);
  const from = (f.page - 1) * CRM_PAGE_SIZE;
  const { data, count, error } = await applyFilters(
    supabase
      .from("crm_accounts")
      .select(ACCOUNT_COLUMNS, { count: "exact" })
      .eq("owner_org_id", org),
    f,
  )
    .order(column, { ascending })
    .order("id")
    .range(from, from + CRM_PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []).map(toAccount), total: count ?? 0 };
}

/** Every company matching the filters (for the board and the CSV export), paged under the hood. */
export async function allAccounts(supabase: Supabase, org: string, f: CrmFilters, limit = 5000) {
  const { column, ascending } = sortColumn(f);
  const rows: AccountRow[] = [];
  for (let from = 0; from < limit; from += 1000) {
    const { data, error } = await applyFilters(
      supabase.from("crm_accounts").select(ACCOUNT_COLUMNS).eq("owner_org_id", org),
      f,
    )
      .order(column, { ascending })
      .order("id")
      .range(from, Math.min(from + 999, limit - 1));
    if (error) throw error;
    rows.push(...(data ?? []).map(toAccount));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export async function loadAccount(supabase: Supabase, org: string, id: string) {
  const { data, error } = await supabase
    .from("crm_accounts")
    .select(ACCOUNT_COLUMNS)
    .eq("owner_org_id", org)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? toAccount(data) : null;
}

export interface ContactRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  locale: "bg" | "en";
}

export async function loadContacts(supabase: Supabase, account: string): Promise<ContactRow[]> {
  const { data, error } = await supabase
    .from("crm_contacts")
    .select("id, full_name, email, phone, role, locale")
    .eq("account_id", account)
    .order("full_name");
  if (error) throw error;
  return (data ?? []).map((c) => ({
    id: c.id as string,
    fullName: c.full_name as string,
    email: (c.email as string | null) ?? null,
    phone: (c.phone as string | null) ?? null,
    role: (c.role as string | null) ?? null,
    locale: c.locale as "bg" | "en",
  }));
}

export interface TaskRow {
  id: string;
  title: string;
  dueDate: string | null;
  status: "open" | "done";
  assigneeId: string | null;
  relatedType: "crm_account" | "crm_contact" | null;
  relatedId: string | null;
  completedAt: string | null;
}

const TASK_COLUMNS =
  "id, title, due_date, status, assignee_id, related_type, related_id, completed_at";
function toTask(t: Record<string, unknown>): TaskRow {
  return {
    id: t.id as string,
    title: t.title as string,
    dueDate: (t.due_date as string | null) ?? null,
    status: t.status as TaskRow["status"],
    assigneeId: (t.assignee_id as string | null) ?? null,
    relatedType: (t.related_type as TaskRow["relatedType"]) ?? null,
    relatedId: (t.related_id as string | null) ?? null,
    completedAt: (t.completed_at as string | null) ?? null,
  };
}

/** Tasks about the company or any of its contacts: open first by due date, then done. */
export async function loadAccountTasks(supabase: Supabase, account: string, contactIds: string[]) {
  const related = [account, ...contactIds];
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .in("related_id", related)
    .order("status")
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map(toTask);
}

/** Tasks of the workspace for the Tasks page. */
export async function listTasks(
  supabase: Supabase,
  org: string,
  opts: { assignee: string | null; status: "open" | "done" },
) {
  let q = supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("owner_org_id", org)
    .eq("status", opts.status);
  if (opts.assignee) q = q.eq("assignee_id", opts.assignee);
  const { data, error } =
    opts.status === "open"
      ? await q
          .order("due_date", { ascending: true, nullsFirst: false })
          .order("created_at")
          .limit(500)
      : await q.order("completed_at", { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []).map(toTask);
}

export interface NoteRow {
  id: string;
  body: string;
  authorId: string | null;
  relatedType: "crm_account" | "crm_contact";
  relatedId: string;
  createdAt: string;
  updatedAt: string;
}

export async function loadNotes(supabase: Supabase, account: string, contactIds: string[]) {
  const { data, error } = await supabase
    .from("notes")
    .select("id, body, author_id, related_type, related_id, created_at, updated_at")
    .in("related_id", [account, ...contactIds])
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((n): NoteRow => ({
    id: n.id as string,
    body: n.body as string,
    authorId: (n.author_id as string | null) ?? null,
    relatedType: n.related_type as NoteRow["relatedType"],
    relatedId: n.related_id as string,
    createdAt: n.created_at as string,
    updatedAt: n.updated_at as string,
  }));
}

export interface ActivityRow {
  id: string;
  type: string;
  actorId: string | null;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export async function loadTimeline(supabase: Supabase, account: string, limit = 200) {
  const { data, error } = await supabase
    .from("activities")
    .select("id, type, actor_user_id, payload, occurred_at")
    .eq("related_type", "crm_account")
    .eq("related_id", account)
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((a): ActivityRow => ({
    id: a.id as string,
    type: a.type as string,
    actorId: (a.actor_user_id as string | null) ?? null,
    payload: (a.payload as Record<string, unknown>) ?? {},
    occurredAt: a.occurred_at as string,
  }));
}

/** Company names for tasks on the Tasks page (a task points at a company or one of its contacts). */
export async function accountsForTasks(supabase: Supabase, tasks: readonly TaskRow[]) {
  const contactIds = tasks.filter((t) => t.relatedType === "crm_contact").map((t) => t.relatedId!);
  const contactAccount = new Map<string, string>();
  if (contactIds.length) {
    const { data } = await supabase
      .from("crm_contacts")
      .select("id, account_id")
      .in("id", contactIds);
    for (const c of data ?? []) contactAccount.set(c.id as string, c.account_id as string);
  }
  const accountOf = (t: TaskRow) =>
    t.relatedType === "crm_account"
      ? t.relatedId
      : t.relatedId
        ? (contactAccount.get(t.relatedId) ?? null)
        : null;
  const ids = [...new Set(tasks.map(accountOf).filter((id): id is string => id != null))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await supabase.from("crm_accounts").select("id, name").in("id", ids);
    for (const a of data ?? []) names.set(a.id as string, a.name as string);
  }
  return { accountOf, names };
}
