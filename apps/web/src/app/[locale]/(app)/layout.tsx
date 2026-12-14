import type { Locale } from "@esg/i18n";
import { Bell, LifeBuoy, LogOut, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppFrame } from "@/components/app-frame";
import { SubmitButton } from "@/components/form";
import { LocaleSwitch } from "@/components/locale-switch";
import { OrgSwitcher } from "@/components/org-switcher";
import { ThemeSwitch } from "@/components/theme-switch";
import { Link, redirect } from "@/i18n/navigation";
import { loadSubscription } from "@/lib/billing";
import { partnerWorkspaces } from "@/lib/features";
import { pendingLegal } from "@/lib/legal";
import { unreadCount } from "@/lib/notifications";
import {
  getActiveMembership,
  getMemberships,
  getStaffRole,
  getUser,
  rememberLocale,
} from "@/lib/session";
import { endVisitAction } from "../staff/visit-actions";
import { formatDateTime } from "@esg/i18n";
import { createClient } from "@/lib/supabase/server";
import { accessState, trialDaysLeft } from "@esg/billing";
import { signOut } from "../(auth)/actions";

export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = (await params).locale as Locale;
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale });
  const [memberships, staffRole] = await Promise.all([
    getMemberships(user.id),
    getStaffRole(user.id),
  ]);
  // Our own staff without a company of their own work in the staff console.
  if (memberships.length === 0)
    return redirect({ href: staffRole ? "/staff" : "/onboarding", locale });
  const active = (await getActiveMembership(memberships))!;
  // New or changed legal texts are accepted once before working on (support visits excepted).
  if (!active.support && (await pendingLegal(user.id, active)).length > 0)
    return redirect({ href: "/legal/accept", locale });
  await rememberLocale(user.id, locale);
  const t = await getTranslations("app");
  const tCommon = await getTranslations("common");
  const tNotes = await getTranslations("notifications");
  const name = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  const banner =
    active.organizationType === "sme" && !active.support
      ? await planBanner(active.organizationId)
      : null;
  const unread = await unreadCount(await createClient(), active.organizationId);

  return (
    <AppFrame
      showSetup={active.organizationType === "sme"}
      partners={partnerWorkspaces()}
      topBar={
        <>
          <OrgSwitcher memberships={memberships} activeId={active.organizationId} />
          <Link
            href="/onboarding"
            title={t("newOrganization")}
            className="flex size-9 items-center justify-center rounded-md text-secondary hover:bg-surface-2 hover:text-primary"
          >
            <Plus aria-hidden="true" className="size-5" />
            <span className="sr-only">{t("newOrganization")}</span>
          </Link>
          {staffRole ? (
            <Link
              href="/staff"
              title={t("staffConsole")}
              className="flex size-9 items-center justify-center rounded-md text-secondary hover:bg-surface-2 hover:text-primary"
            >
              <LifeBuoy aria-hidden="true" className="size-5" />
              <span className="sr-only">{t("staffConsole")}</span>
            </Link>
          ) : null}
          <Link
            href="/notifications"
            title={t("nav.notifications")}
            className="relative flex size-9 items-center justify-center rounded-md text-secondary hover:bg-surface-2 hover:text-primary"
            data-testid="bell"
          >
            <Bell aria-hidden="true" className="size-5" />
            <span className="sr-only">
              {unread > 0 ? tNotes("bellUnread", { count: unread }) : tNotes("bell")}
            </span>
            {unread > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] leading-4 font-semibold text-white"
              >
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
          <ThemeSwitch />
          <LocaleSwitch />
          <span className="hidden max-w-40 truncate text-sm text-secondary lg:inline" title={name}>
            {name}
          </span>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <SubmitButton variant="ghost" size="sm">
              <LogOut aria-hidden="true" />
              <span className="hidden sm:inline">{tCommon("signOut")}</span>
              <span className="sr-only sm:hidden">{tCommon("signOut")}</span>
            </SubmitButton>
          </form>
        </>
      }
    >
      {active.support ? (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-input)] border border-danger-600/40 bg-danger-50 px-4 py-3 text-sm text-primary"
        >
          <span>
            {active.support.kind === "break_glass"
              ? t("supportBanner.breakGlass", {
                  organization: active.organizationName,
                  time: formatDateTime(active.support.expiresAt, locale),
                })
              : t("supportBanner.consent", {
                  organization: active.organizationName,
                  time: formatDateTime(active.support.expiresAt, locale),
                })}
          </span>
          <form action={endVisitAction}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="orgId" value={active.organizationId} />
            <input type="hidden" name="accessId" value={active.support.accessId} />
            <SubmitButton variant="secondary" size="sm">
              {t("supportBanner.end")}
            </SubmitButton>
          </form>
        </div>
      ) : null}
      {active.suspended && !active.support ? (
        <div
          role="status"
          className="mb-4 rounded-[var(--radius-input)] border border-danger-600/40 bg-danger-50 px-4 py-3 text-sm text-primary"
        >
          {t("suspendedBanner")}
        </div>
      ) : null}
      {banner ? (
        <div
          role="status"
          className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-input)] border px-4 py-3 text-sm ${
            banner.tone === "warning"
              ? "border-danger-600/40 bg-danger-50 text-primary"
              : "border-brand-600/40 bg-brand-50 text-primary"
          }`}
        >
          <span>{t(`planBanner.${banner.key}`, { days: banner.days })}</span>
          <Link href="/billing" className="font-medium text-brand-700 underline underline-offset-4">
            {t("planBanner.action")}
          </Link>
        </div>
      ) : null}
      {active.organizationType !== "sme" && !partnerWorkspaces() ? (
        <div
          role="status"
          className="mb-4 rounded-[var(--radius-input)] border border-border-strong bg-surface-2 px-4 py-3 text-sm"
        >
          {t("partnersOff")}
        </div>
      ) : null}
      {children}
    </AppFrame>
  );
}

/** A note above every page when the trial is ending or the plan needs attention. */
async function planBanner(orgId: string) {
  const { subscription } = await loadSubscription(await createClient(), orgId);
  const state = accessState(subscription);
  const days = trialDaysLeft(subscription);
  if (state === "trial" && days <= 5) return { key: "trialEnding", days, tone: "info" } as const;
  if (state === "trial_ended") return { key: "trialEnded", days, tone: "warning" } as const;
  if (state === "past_due") return { key: "pastDue", days, tone: "warning" } as const;
  if (state === "inactive") return { key: "inactive", days, tone: "warning" } as const;
  return null;
}
