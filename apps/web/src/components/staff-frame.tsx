"use client";

import { AppShell } from "@esg/ui";
import { Building, LifeBuoy, MessageSquare, ScrollText, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";

/** Frame of the staff console (our own team, step 2.10). */
export function StaffFrame({
  topBar,
  showStaff,
  showLog,
  showFeedback,
  children,
}: {
  topBar: ReactNode;
  showStaff: boolean;
  showLog: boolean;
  showFeedback: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("staff");
  const tApp = useTranslations("app");
  const pathname = usePathname();
  const nav = [
    { href: "/staff", label: t("nav.companies"), icon: Building, show: true },
    { href: "/staff/team", label: t("nav.team"), icon: Users, show: showStaff },
    { href: "/staff/feedback", label: t("nav.feedback"), icon: MessageSquare, show: showFeedback },
    { href: "/staff/log", label: t("nav.log"), icon: ScrollText, show: showLog },
  ];
  return (
    <AppShell
      brand={
        <Link href="/staff" className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-on-brand">
            <LifeBuoy aria-hidden="true" className="size-4" />
          </span>
          {t("brand")}
        </Link>
      }
      nav={nav
        .filter((n) => n.show)
        .map((n) => ({
          href: n.href,
          label: n.label,
          icon: n.icon,
          active:
            n.href === "/staff"
              ? pathname === "/staff" || pathname.startsWith("/staff/orgs")
              : pathname.startsWith(n.href),
        }))}
      renderLink={({ href, children: content, ...props }) => (
        <Link href={href} {...props}>
          {content}
        </Link>
      )}
      labels={{
        skipToContent: tApp("shell.skipToContent"),
        navigation: tApp("shell.navigation"),
        collapseSidebar: tApp("shell.collapseSidebar"),
        expandSidebar: tApp("shell.expandSidebar"),
        openMenu: tApp("shell.openMenu"),
        closeMenu: tApp("shell.closeMenu"),
      }}
      topBar={topBar}
      mobileMenuFooter={topBar}
    >
      {children}
    </AppShell>
  );
}
