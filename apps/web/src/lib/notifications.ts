import "server-only";
import { isLocale, type Locale } from "@esg/i18n";
import { sendEmail, type SendResult } from "./email";
import { siteUrl } from "./env";
import {
  groupForEmail,
  notificationEmail,
  type EmailMode,
  type NotificationKind,
} from "./notifications-core";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  payload: Record<string, unknown>;
  createdAt: string;
  readAt: string | null;
}

/** The signed-in person's notifications in the active company, newest first. */
export async function loadNotifications(supabase: Supabase, org: string, limit = 100) {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, payload, created_at, read_at")
    .eq("organization_id", org)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r): NotificationItem => ({
    id: r.id as string,
    kind: r.kind as NotificationKind,
    payload: (r.payload as Record<string, unknown>) ?? {},
    createdAt: r.created_at as string,
    readAt: (r.read_at as string | null) ?? null,
  }));
}

export async function unreadCount(supabase: Supabase, org: string): Promise<number> {
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", org)
    .is("read_at", null);
  return count ?? 0;
}

export async function loadEmailMode(
  supabase: Supabase,
  org: string,
  userId: string,
): Promise<EmailMode> {
  const { data } = await supabase
    .from("notification_settings")
    .select("email_mode")
    .eq("organization_id", org)
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.email_mode as EmailMode | undefined) ?? "instant";
}

// ── Jobs (cron, service role) ───────────────────────────────────────────────────

interface PendingRow {
  id: string;
  user_id: string;
  email: string;
  locale: string;
  organization_id: string;
  organization_name: string;
  kind: NotificationKind;
  payload: Record<string, unknown>;
}

/** Adds the day's reminders (expiry, trial end, due actions, stale data). */
export async function runScan(): Promise<number> {
  const { data, error } = await createAdminClient().rpc("scan_notifications");
  if (error) throw error;
  return Number(data ?? 0);
}

/**
 * Emails what is waiting: "instant" every few minutes, "daily" once a day as a digest. One email
 * per person and company; each notification is marked so it is never sent twice.
 */
export async function deliverEmails(mode: Exclude<EmailMode, "off">) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("pending_notification_emails", { mode });
  if (error) throw error;
  const counts: Record<SendResult, number> = { sent: 0, skipped: 0, failed: 0 };
  for (const group of groupForEmail((data ?? []) as PendingRow[])) {
    const first = group[0]!;
    const locale: Locale = isLocale(first.locale) ? first.locale : "bg";
    const email = notificationEmail({
      locale,
      organizationName: first.organization_name,
      items: group.map((g) => ({ kind: g.kind, payload: g.payload ?? {} })),
      siteUrl: siteUrl(),
      digest: mode === "daily",
    });
    const result = await sendEmail(first.email, email);
    counts[result] += group.length;
    // Failed sends stay pending and are tried again on the next run.
    if (result !== "failed") {
      await admin.rpc("mark_notifications_emailed", {
        ids: group.map((g) => g.id),
        result,
      });
    }
  }
  return counts;
}
