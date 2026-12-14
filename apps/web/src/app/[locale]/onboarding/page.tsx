import type { Locale } from "@esg/i18n";
import { getTranslations } from "next-intl/server";
import { CenteredPage } from "@/components/centered-page";
import { redirect } from "@/i18n/navigation";
import { creatableOrgTypes } from "@/lib/features";
import { pendingLegal } from "@/lib/legal";
import { getUser } from "@/lib/session";
import { CreateOrganizationForm } from "./form";

export default async function OnboardingPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = await getUser();
  if (!user)
    return redirect({ href: { pathname: "/login", query: { next: "/onboarding" } }, locale });
  const needsTerms = (await pendingLegal(user.id, null)).length > 0;
  const t = await getTranslations("onboarding");
  return (
    <CenteredPage width="lg">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-secondary">{t("subtitle")}</p>
      </header>
      <CreateOrganizationForm types={[...creatableOrgTypes()]} needsTerms={needsTerms} />
    </CenteredPage>
  );
}
