import "server-only";
import {
  canEditSection,
  isPlatformRole,
  isRole,
  isSection,
  type PlatformRole,
  type Role,
  type Section,
} from "@esg/auth";
import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "./supabase/server";

export const ACTIVE_ORG_COOKIE = "esg_org";

export interface Membership {
  organizationId: string;
  organizationName: string;
  organizationType: string;
  role: Role;
  /** Sections assigned to this member; only limits contributors (see canEditSection). */
  sections: Section[];
  /** Step 2.10: suspended by the platform; read-only for its members. */
  suspended: boolean;
  /** Set when this is not a membership but our staff's time-limited, read-only support access. */
  support?: { accessId: string; kind: "consent" | "break_glass"; expiresAt: string };
}

/** Whether the member may change data in this section (contributors: assigned sections only). */
export function canEdit(member: Membership | null | undefined, section: Section): boolean {
  return member != null && canEditSection(member.role, member.sections, section);
}

/** The signed-in user, verified with Supabase Auth, or null. Cached per request. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

type OrgEmbed =
  { legal_name: string; type: string; suspended_at: string | null } | null | undefined;
const embedded = (v: unknown) => (Array.isArray(v) ? v[0] : v) as OrgEmbed;

/**
 * The user's active memberships with organisation names. RLS limits this to the user's own rows.
 * Staff also get the companies they have open support access to, as read-only viewers.
 */
export const getMemberships = cache(async (userId: string): Promise<Membership[]> => {
  const supabase = await createClient();
  const [{ data: rows, error }, support] = await Promise.all([
    supabase
      .from("memberships")
      .select(
        "organization_id, role, organizations(legal_name, type, suspended_at), section_assignments(section)",
      )
      .eq("user_id", userId)
      .eq("status", "active"),
    supabase
      .from("support_access")
      .select(
        "id, kind, expires_at, organization_id, organizations(legal_name, type, suspended_at)",
      )
      .eq("staff_user_id", userId)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString()),
  ]);
  if (error) throw error;
  const own: Membership[] = (rows ?? [])
    .map((r) => {
      const org = embedded(r.organizations);
      return {
        organizationId: r.organization_id as string,
        organizationName: org?.legal_name ?? "",
        organizationType: org?.type ?? "sme",
        role: r.role as Role,
        sections: ((r.section_assignments ?? []) as { section: string }[])
          .map((a) => a.section)
          .filter(isSection),
        suspended: org?.suspended_at != null,
      };
    })
    .filter((m) => isRole(m.role));
  const mine = new Set(own.map((m) => m.organizationId));
  const visits: Membership[] = (support.data ?? [])
    .filter((a) => !mine.has(a.organization_id as string) && embedded(a.organizations))
    .map((a) => {
      const org = embedded(a.organizations)!;
      return {
        organizationId: a.organization_id as string,
        organizationName: org.legal_name,
        organizationType: org.type,
        role: "viewer" as const,
        sections: [],
        suspended: org.suspended_at != null,
        support: {
          accessId: a.id as string,
          kind: a.kind as "consent" | "break_glass",
          expiresAt: a.expires_at as string,
        },
      };
    });
  return [...own, ...visits].sort((a, b) =>
    a.organizationName.localeCompare(b.organizationName, "bg"),
  );
});

/** The user's platform staff role (our own team), or null for everyone else. */
export const getStaffRole = cache(async (userId: string): Promise<PlatformRole | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("platform_staff")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  return isPlatformRole(data?.role) ? data.role : null;
});

/** The organisation the user is working in: the cookie's choice if still valid, else the first. */
export async function getActiveMembership(memberships: Membership[]): Promise<Membership | null> {
  const chosen = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  // Support access is opened deliberately; it is never the default workspace.
  return (
    memberships.find((m) => m.organizationId === chosen) ??
    memberships.find((m) => !m.support) ??
    memberships[0] ??
    null
  );
}

export async function setActiveOrganization(organizationId: string) {
  (await cookies()).set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** Remembers the language the user is using, so emails and the next sign-in use it too. */
export async function rememberLocale(userId: string, locale: "bg" | "en") {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("locale").eq("id", userId).maybeSingle();
  if (data && data.locale !== locale) {
    await supabase.from("profiles").update({ locale }).eq("id", userId);
  }
}
