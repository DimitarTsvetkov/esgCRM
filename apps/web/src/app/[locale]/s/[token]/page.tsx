import { formatDate, type Locale } from "@esg/i18n";
import { buttonVariants } from "@esg/ui";
import { Download } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { CenteredPage } from "@/components/centered-page";
import { PassportSummary, type PublicPassport } from "@/components/passport-summary";
import { Link } from "@/i18n/navigation";
import { visitorHash } from "@/lib/passport";
import { isShareToken } from "@/lib/share-core";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Opened =
  | { state: "revoked" | "expired" }
  | (Omit<PublicPassport, "status"> & {
      state: "open";
      expires_at: string;
      report_status: PublicPassport["status"];
    });

/**
 * The page behind a share link: the passport a company sent, with PDF downloads. No account
 * needed. Opening it is counted (salted daily hashes, never IP addresses).
 */
export default async function SharedPassportPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale: l, token } = await params;
  const locale = l as Locale;
  const t = await getTranslations("share.public");
  let opened: Opened | null = null;
  if (isShareToken(token)) {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("open_share_link", {
      token,
      ip_hash: visitorHash(ip ?? null),
      ua_hash: visitorHash(h.get("user-agent")),
    });
    if (error) console.error("open_share_link failed", error.message);
    opened = (data as Opened | null) ?? null;
  }
  const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

  if (!opened || opened.state !== "open") {
    return (
      <CenteredPage>
        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">{t("closedTitle")}</h1>
          <p role="alert" className="text-sm text-secondary">
            {opened ? t(`closed.${opened.state}`) : t("closed.unknown")}
          </p>
          <p className="text-sm text-secondary">{t("askAgain")}</p>
        </div>
      </CenteredPage>
    );
  }

  const report: PublicPassport = { ...opened, status: opened.report_status };
  const downloadable = report.status !== "revoked";
  return (
    <CenteredPage width="lg">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("title", { company: report.legal_name })}</h1>
        <p className="text-sm text-secondary">
          {t("intro", { date: formatDate(opened.expires_at, locale) })}
        </p>
      </div>
      {downloadable ? (
        <div className="flex flex-wrap gap-3">
          {(["bg", "en"] as const).map((lang) => (
            <a
              key={lang}
              href={`/api/share/${token}/pdf?locale=${lang}`}
              className={buttonVariants({ variant: lang === locale ? "primary" : "secondary" })}
              download
            >
              <Download aria-hidden="true" />
              {t(`download.${lang}`)}
            </a>
          ))}
        </div>
      ) : null}
      <PassportSummary report={report} locale={locale} />
      <p className="text-sm text-secondary">
        {t("checkAnytime")}{" "}
        <Link href={`/v/${report.verify_code}`} className={linkClass}>
          {t("checkLink")}
        </Link>
      </p>
    </CenteredPage>
  );
}
