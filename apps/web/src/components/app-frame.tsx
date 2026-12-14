"use client";

import { AppShell } from "@esg/ui";
import {
  ArrowLeftRight,
  Award,
  Building2,
  Briefcase,
  CheckSquare,
  ClipboardList,
  CreditCard,
  FileText,
  FileUp,
  Footprints,
  Gauge,
  Inbox,
  LayoutDashboard,
  Leaf,
  MessageSquare,
  ListChecks,
  Send,
  Target,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";

const NAV = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/crm", key: "crm", icon: Briefcase },
  { href: "/tasks", key: "tasks", icon: CheckSquare },
  { href: "/requests", key: "requests", icon: Send },
  { href: "/setup", key: "setup", icon: Building2 },
  { href: "/imports", key: "imports", icon: FileUp },
  { href: "/review", key: "review", icon: ListChecks },
  { href: "/transactions", key: "transactions", icon: ArrowLeftRight },
  { href: "/quantities", key: "quantities", icon: Gauge },
  { href: "/footprint", key: "footprint", icon: Footprints },
  { href: "/questionnaire", key: "questionnaire", icon: ClipboardList },
  { href: "/score", key: "score", icon: Award },
  { href: "/plan", key: "plan", icon: Target },
  { href: "/reports", key: "reports", icon: FileText },
  { href: "/inbox", key: "inbox", icon: Inbox },
  { href: "/team", key: "team", icon: Users },
  { href: "/billing", key: "billing", icon: CreditCard },
  { href: "/feedback", key: "feedback", icon: MessageSquare },
] as const;

// The CRM is for partner, bank and buyer workspaces.
const CRM_ONLY = new Set<string>(["crm", "tasks", "requests"]);

// Data entry pages only make sense for an SME (partners and banks get their own views later).
const SME_ONLY = new Set<string>([
  "setup",
  "imports",
  "review",
  "transactions",
  "quantities",
  "footprint",
  "reports",
  "plan",
  "inbox",
  "billing",
]);

// Shown only while partner workspaces are switched on (lib/features.ts).
const PARTNER_FEATURES = new Set<string>(["crm", "tasks", "requests", "inbox"]);

/** The signed-in app frame: sidebar navigation plus the top bar passed in from the server. */
export function AppFrame({
  topBar,
  showSetup,
  partners,
  children,
}: {
  topBar: ReactNode;
  showSetup: boolean;
  /** Whether bank, buyer and partner features are switched on. */
  partners: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("app");
  const tCommon = useTranslations("common");
  const pathname = usePathname();
  return (
    <AppShell
      brand={
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-on-brand">
            <Leaf aria-hidden="true" className="size-4" />
          </span>
          {tCommon("appName")}
        </Link>
      }
      nav={NAV.filter(
        (item) =>
          (showSetup ? !CRM_ONLY.has(item.key) : !SME_ONLY.has(item.key)) &&
          (partners || !PARTNER_FEATURES.has(item.key)),
      ).map((item) => ({
        href: item.href,
        label: t(`nav.${item.key}`),
        icon: item.icon,
        active: pathname === item.href || pathname.startsWith(`${item.href}/`),
      }))}
      renderLink={({ href, children: content, ...props }) => (
        <Link href={href} {...props}>
          {content}
        </Link>
      )}
      labels={{
        skipToContent: t("shell.skipToContent"),
        navigation: t("shell.navigation"),
        collapseSidebar: t("shell.collapseSidebar"),
        expandSidebar: t("shell.expandSidebar"),
        openMenu: t("shell.openMenu"),
        closeMenu: t("shell.closeMenu"),
      }}
      topBar={topBar}
      mobileMenuFooter={topBar}
    >
      {children}
    </AppShell>
  );
}
