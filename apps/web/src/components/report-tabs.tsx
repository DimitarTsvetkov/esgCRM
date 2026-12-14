import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const TABS = [
  { key: "passport", href: "/reports" },
  { key: "vsme", href: "/reports/vsme" },
] as const;

/** Switches between the two documents a company issues: the ESG Passport and the VSME report. */
export async function ReportTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  const t = await getTranslations("reports.tabs");
  return (
    <nav aria-label={t("label")} className="flex gap-1 border-b border-border">
      {TABS.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "-mb-px border-b-2 border-brand-600 px-3 py-2 text-sm font-semibold text-primary"
                : "-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-secondary hover:text-primary"
            }
          >
            {tab.key === "passport" ? t("passport") : t("vsme")}
          </Link>
        );
      })}
    </nav>
  );
}
