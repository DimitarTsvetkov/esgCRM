import type { Locale } from "@esg/i18n";
import { formatVerifyCode } from "@esg/pdf";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { CenteredPage } from "@/components/centered-page";
import { PassportSummary, type PublicPassport } from "@/components/passport-summary";
import { Link } from "@/i18n/navigation";
import { visitorHash } from "@/lib/passport";
import { createClient } from "@/lib/supabase/server";
import { LookupForm } from "../lookup-form";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Public check page for one passport. It shows only the fields the report rules allow,
 * never the snapshot itself, and the view is logged with salted hashes, not IP addresses.
 */
export default async function VerifyPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale: l, code: raw } = await params;
  const locale = l as Locale;
  const t = await getTranslations("verify");
  const code = formatVerifyCode(decodeURIComponent(raw));
  let report: PublicPassport | null = null;
  if (code) {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("verify_report", {
      code,
      ip_hash: visitorHash(ip ?? null),
      ua_hash: visitorHash(h.get("user-agent")),
    });
    if (error) console.error("verify_report failed", error.message);
    report = (data as PublicPassport | null) ?? null;
  }
  const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

  if (!report) {
    return (
      <CenteredPage>
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{t("title")}</h1>
          <p role="alert" className="text-sm text-secondary">
            {code ? t("notFound") : t("invalid")}
          </p>
        </div>
        <LookupForm locale={locale} />
      </CenteredPage>
    );
  }

  return (
    <CenteredPage width="lg">
      <h1 className="text-xl font-semibold">
        {report.kind === "vsme_basic"
          ? t("resultVsme", { company: report.legal_name })
          : t("result", { company: report.legal_name })}
      </h1>
      <PassportSummary report={report} locale={locale} />
      <Link href="/v" className={linkClass}>
        {t("another")}
      </Link>
    </CenteredPage>
  );
}
