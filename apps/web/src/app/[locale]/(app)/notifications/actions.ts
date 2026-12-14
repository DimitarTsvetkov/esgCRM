"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { dbErrorKey } from "@/lib/errors";
import { EMAIL_MODES, notificationView, type NotificationKind } from "@/lib/notifications-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Row-level security limits every change to the person's own notifications and settings.

async function context(form: FormData) {
  const locale = (isLocale(form.get("locale")) ? form.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) return null;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (!active) return null;
  return { locale, user, active, supabase: await createClient() };
}

function refresh() {
  revalidatePath("/[locale]", "layout");
}

/** Marks one notification read and opens the page it is about. */
export async function openNotification(form: FormData): Promise<void> {
  const ctx = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!ctx || !id.success) return;
  const { data } = await ctx.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id.data)
    .select("kind, payload")
    .maybeSingle();
  refresh();
  if (!data) return;
  const view = notificationView(
    {
      kind: data.kind as NotificationKind,
      payload: (data.payload as Record<string, unknown>) ?? {},
    },
    ctx.locale,
  );
  redirect({ href: view.href, locale: ctx.locale });
}

export async function markRead(form: FormData): Promise<void> {
  const ctx = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!ctx || !id.success) return;
  await ctx.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id.data)
    .is("read_at", null);
  refresh();
}

export async function markAllRead(form: FormData): Promise<void> {
  const ctx = await context(form);
  if (!ctx) return;
  await ctx.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("organization_id", ctx.active.organizationId)
    .is("read_at", null);
  refresh();
}

export interface SettingsState {
  ok?: boolean;
  error?: string;
}

export async function saveEmailMode(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const ctx = await context(form);
  const mode = z.enum(EMAIL_MODES).safeParse(form.get("emailMode"));
  if (!ctx || !mode.success) return { error: "generic" };
  const { error } = await ctx.supabase.from("notification_settings").upsert(
    {
      user_id: ctx.user.id,
      organization_id: ctx.active.organizationId,
      email_mode: mode.data,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,organization_id" },
  );
  if (error) return { error: dbErrorKey(error) };
  refresh();
  return { ok: true };
}
