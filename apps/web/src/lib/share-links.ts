import "server-only";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ShareLinkRow {
  id: string;
  reportId: string;
  token: string;
  label: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  views: number;
  lastViewedAt: string | null;
}

/** The company's share links, newest first, with how often and when each was last opened. */
export async function listShareLinks(supabase: Supabase, org: string): Promise<ShareLinkRow[]> {
  const { data, error } = await supabase
    .from("share_links")
    .select("id, report_id, token, label, expires_at, revoked_at, created_at")
    .eq("organization_id", org)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const links = data ?? [];
  const stats = new Map<string, { views: number; last: string | null }>();
  const ids = links.map((l) => l.id as string);
  for (let from = 0; ids.length > 0; from += 1000) {
    const { data: views, error: e } = await supabase
      .from("share_link_views")
      .select("link_id, viewed_at")
      .in("link_id", ids)
      .order("id")
      .range(from, from + 999);
    if (e) throw e;
    for (const v of views ?? []) {
      const s = stats.get(v.link_id as string) ?? { views: 0, last: null };
      s.views += 1;
      if (!s.last || (v.viewed_at as string) > s.last) s.last = v.viewed_at as string;
      stats.set(v.link_id as string, s);
    }
    if (!views || views.length < 1000) break;
  }
  return links.map((l) => ({
    id: l.id as string,
    reportId: l.report_id as string,
    token: l.token as string,
    label: l.label as string,
    expiresAt: l.expires_at as string,
    revokedAt: (l.revoked_at as string | null) ?? null,
    createdAt: l.created_at as string,
    views: stats.get(l.id as string)?.views ?? 0,
    lastViewedAt: stats.get(l.id as string)?.last ?? null,
  }));
}
