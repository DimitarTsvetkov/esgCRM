import type { Locale } from "@esg/i18n";
import { getTranslations } from "next-intl/server";
import { CenteredPage } from "@/components/centered-page";
import { redirect } from "@/i18n/navigation";
import { pendingLegal } from "@/lib/legal";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { AcceptForm } from "./form";

/** Asks once for the current terms, privacy notice and (owners) the data processing agreement. */
export default async function AcceptLegalPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale });
  const memberships = await getMemberships(user.id);
  const active = await getActiveMembership(memberships);
  const pending = await pendingLegal(user.id, active);
  if (pending.length === 0) return redirect({ href: "/dashboard", locale });
  const t = await getTranslations("legal.accept");
  const terms = pending.includes("terms") || pending.includes("privacy");
  const dpa = pending.includes("dpa");
  return (
    <CenteredPage width="lg">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-secondary">
          {dpa && active ? t("introOwner", { organization: active.organizationName }) : t("intro")}
        </p>
      </header>
      <AcceptForm terms={terms} dpa={dpa} />
    </CenteredPage>
  );
}
