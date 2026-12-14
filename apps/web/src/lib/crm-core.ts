// Pure helpers for the CRM pages (no server or database code), so they can be unit tested.

export const CRM_PAGE_SIZE = 25;
export const CRM_TABS = ["overview", "requests", "contacts", "tasks", "notes", "timeline"] as const;
export type CrmTab = (typeof CRM_TABS)[number];
export const CRM_SORTS = ["name", "updated", "created"] as const;
export type CrmSort = (typeof CRM_SORTS)[number];

export interface CrmFilters {
  q: string;
  stage: string | null;
  tag: string | null;
  manager: string | null;
  archived: boolean;
  sort: CrmSort;
  page: number;
  view: "list" | "board";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseFilters(params: Params): CrmFilters {
  const sort = one(params.sort);
  const page = Number.parseInt(one(params.page), 10);
  return {
    q: one(params.q).trim().slice(0, 100),
    stage: isUuid(one(params.stage)) || one(params.stage) === "none" ? one(params.stage) : null,
    tag: one(params.tag).trim().slice(0, 40) || null,
    manager: isUuid(one(params.manager)) ? one(params.manager) : null,
    archived: one(params.archived) === "1",
    sort: (CRM_SORTS as readonly string[]).includes(sort) ? (sort as CrmSort) : "name",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
    view: one(params.view) === "board" ? "board" : "list",
  };
}

/** The query string for these filters, leaving out defaults; `patch` overrides values. */
export function filterQuery(f: CrmFilters, patch: Partial<CrmFilters> = {}): string {
  const v = { ...f, ...patch };
  const q = new URLSearchParams();
  if (v.q) q.set("q", v.q);
  if (v.stage) q.set("stage", v.stage);
  if (v.tag) q.set("tag", v.tag);
  if (v.manager) q.set("manager", v.manager);
  if (v.archived) q.set("archived", "1");
  if (v.sort !== "name") q.set("sort", v.sort);
  if (v.page > 1) q.set("page", String(v.page));
  if (v.view !== "list") q.set("view", v.view);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * Tags typed as "транспорт, София; ключов": split on commas or semicolons, trimmed, spaces
 * collapsed, duplicates (ignoring case) dropped. At most 20 tags of up to 40 characters.
 */
export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of input.split(/[,;]/)) {
    const tag = raw.replace(/\s+/g, " ").trim().slice(0, 40);
    const key = tag.toLocaleLowerCase("bg");
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === 20) break;
  }
  return tags;
}

/** Escapes % and _ for a PostgREST ilike pattern, and drops characters PostgREST treats as syntax. */
export function ilikePattern(q: string): string {
  return `%${q.replace(/[,()*\\]/g, " ").replace(/[%_]/g, (c) => `\\${c}`)}%`;
}

/** A website as typed ("firma.bg") with a scheme added, or null when it isn't a web address. */
export function normaliseWebsite(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!url.hostname.includes(".")) return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Whether a task is overdue on `today` (YYYY-MM-DD, the user's local date). */
export function isOverdue(due: string | null, status: string, today: string): boolean {
  return status === "open" && due !== null && due < today;
}
