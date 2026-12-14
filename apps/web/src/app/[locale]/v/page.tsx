import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CenteredPage } from "@/components/centered-page";
import { LookupForm } from "./lookup-form";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Public: type the code printed on a passport to check it. */
export default async function VerifyLookupPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const t = await getTranslations("verify");
  return (
    <CenteredPage>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-secondary">{t("description")}</p>
      </div>
      <LookupForm locale={locale} error={query.error ? t("invalid") : undefined} />
    </CenteredPage>
  );
}
