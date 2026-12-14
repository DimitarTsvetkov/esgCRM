import { can } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Alert, Card, CardBody, PageHeader } from "@esg/ui";
import { Check } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { loadProfile } from "@/lib/profile";
import { isSetupStep, SETUP_STEPS, stepNumber } from "@/lib/profile-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { CompanyForm, DataSourceForm, GoalForm, OperationsForm, PeopleForm } from "../forms";

export default async function SetupStepPage({
  params,
}: {
  params: Promise<{ locale: string; step: string }>;
}) {
  const { locale: rawLocale, step } = await params;
  const locale = rawLocale as Locale;
  if (!isSetupStep(step)) notFound();
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  if (active.organizationType !== "sme") return redirect({ href: "/dashboard", locale });
  const data = await loadProfile(active.organizationId);
  if (!data) notFound();
  const t = await getTranslations("setup");
  const editable = can(active.role, "org.update");
  const current = stepNumber(step);
  const reached = data.profile.onboardingStep;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("stepOf", { current, total: SETUP_STEPS.length })}
      />
      <nav aria-label={t("title")}>
        <ol className="flex flex-wrap gap-2 text-sm">
          {SETUP_STEPS.map((s, i) => {
            const n = i + 1;
            const isCurrent = s === step;
            const done = n < reached && !data.profile.onboardingSkipped.includes(s);
            const reachable = n <= reached;
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className={
                    "flex size-6 items-center justify-center rounded-full text-xs font-semibold " +
                    (isCurrent
                      ? "bg-brand-600 text-on-brand"
                      : done
                        ? "bg-brand-50 text-brand-700"
                        : "bg-surface-2 text-secondary")
                  }
                >
                  {done && !isCurrent ? <Check className="size-3.5" /> : n}
                </span>
                {t(`steps.${s}`)}
              </>
            );
            return (
              <li key={s}>
                {reachable && !isCurrent ? (
                  <Link
                    href={`/setup/${s}`}
                    className="flex items-center gap-2 rounded-md px-2 py-1 text-secondary hover:bg-surface-2 hover:text-primary"
                  >
                    {content}
                  </Link>
                ) : (
                  <span
                    aria-current={isCurrent ? "step" : undefined}
                    className={
                      "flex items-center gap-2 px-2 py-1 " +
                      (isCurrent ? "font-semibold text-primary" : "text-secondary")
                    }
                  >
                    {content}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <Card>
        <CardBody className="flex flex-col gap-5">
          <p className="text-secondary">{t(`intro.${step}`)}</p>
          {!editable ? <Alert tone="info">{t("readOnly")}</Alert> : null}
          {step === "company" ? (
            <CompanyForm profile={data.profile} editable={editable} locale={locale} />
          ) : step === "operations" ? (
            <OperationsForm sites={data.sites} vehicles={data.vehicles} editable={editable} />
          ) : step === "people" ? (
            <PeopleForm profile={data.profile} editable={editable} />
          ) : step === "data" ? (
            <DataSourceForm profile={data.profile} editable={editable} />
          ) : (
            <GoalForm profile={data.profile} editable={editable} />
          )}
        </CardBody>
      </Card>
    </>
  );
}
