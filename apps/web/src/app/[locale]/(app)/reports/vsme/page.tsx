import { can } from "@esg/auth";
import { canUseFeature } from "@esg/billing";
import { getSection } from "@esg/catalogue";
import type { Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, PageHeader } from "@esg/ui";
import { CheckCircle2, XCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApprovalCard } from "@/components/approval-card";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { ReportTable } from "@/components/report-table";
import { ReportTabs } from "@/components/report-tabs";
import { Link } from "@/i18n/navigation";
import { loadSubscription } from "@/lib/billing";
import { loadOrgFacts, questionnaireYear } from "@/lib/questionnaire";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DRAFT_ISSUE, loadLatestApproval, loadRequireApproval } from "@/lib/approvals";
import { approvalContent, approvalView } from "@/lib/approvals-core";
import { listVsmeReports, prepareVsme, vsmeReadiness } from "@/lib/vsme";
import { issueVsmeAction } from "../actions";

const ERRORS = [
  "not_ready",
  "failed",
  "reason",
  "revoke",
  "plan_required",
  "approval_required",
] as const;
const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function VsmeReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const org = active.organizationId;
  const mayIssue = can(active.role, "reports.issue");
  const t = await getTranslations("vsmePage");
  const tReports = await getTranslations("reports");
  const supabase = await createClient();
  const facts = await loadOrgFacts(supabase, org);
  const { year, years } = questionnaireYear(query.year, facts.reportingYear);
  const [readiness, reports, { subscription }] = await Promise.all([
    vsmeReadiness(supabase, org, year),
    listVsmeReports(supabase, org),
    loadSubscription(supabase, org),
  ]);
  const planAllows = canUseFeature(subscription, "vsmeBasic");
  const error = ERRORS.find((e) => e === query.error);
  // Sign-off before issuing (step 2.9), only when the company switched it on.
  const required = await loadRequireApproval(supabase, org);
  const [prepared, latest] = required
    ? await Promise.all([
        readiness.ready ? prepareVsme(supabase, org, year) : null,
        loadLatestApproval(supabase, org, "vsme_basic", year),
      ])
    : [null, null];
  const approval = approvalView({
    required,
    current: prepared ? approvalContent(prepared.build(DRAFT_ISSUE)) : null,
    latest: latest?.row ?? null,
    userId: user.id,
    role: active.role,
  });

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ReportTabs current="vsme" />
      {query.issued ? <FormMessage tone="info">{t("issued")}</FormMessage> : null}
      {query.revoked ? <FormMessage tone="info">{t("revoked")}</FormMessage> : null}
      {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}

      <Card>
        <CardHeader title={t("issue.title")} />
        <CardBody className="flex flex-col gap-4">
          <form method="get" className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("issue.year")}
              <select
                name="year"
                defaultValue={String(year)}
                className="h-10 rounded-md border border-border bg-surface-1 px-3"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="secondary">
              {t("issue.show")}
            </Button>
          </form>
          <ul className="flex flex-col gap-2">
            {readiness.checks.map((c) => (
              <li key={c.key} className="flex flex-col gap-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {c.ok ? (
                    <CheckCircle2 aria-hidden="true" className="size-4 text-status-good" />
                  ) : (
                    <XCircle aria-hidden="true" className="size-4 text-status-critical" />
                  )}
                  <span className={c.ok ? "text-primary" : "font-medium text-primary"}>
                    <span className="sr-only">{c.ok ? "✓ " : "✗ "}</span>
                    {c.key === "eik"
                      ? t("issue.checks.eik")
                      : t("issue.checks.questionnaire", { year })}
                  </span>
                  {c.ok ? null : c.key === "eik" ? (
                    <Link href="/setup/company" className={linkClass}>
                      {t("issue.fix.eik")}
                    </Link>
                  ) : (
                    <Link href={`/questionnaire?year=${year}`} className={linkClass}>
                      {t("issue.fix.questionnaire")}
                    </Link>
                  )}
                </div>
                {c.key === "questionnaire" && !c.ok ? (
                  <ul className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
                    {readiness.open.map((s) => {
                      const section = getSection(s.code)!;
                      return (
                        <li key={s.code}>
                          <Link
                            href={`/questionnaire/${s.code}?year=${year}`}
                            className={linkClass}
                          >
                            {t("issue.openSection", {
                              code: s.code,
                              title: locale === "bg" ? section.title_bg : section.title_en,
                              done: s.done,
                              required: s.required,
                            })}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-sm text-secondary">
            {readiness.hasCalculation
              ? t("issue.withCalculation", { year })
              : t("issue.withoutCalculation", { year })}
          </p>
          {!mayIssue ? (
            <p className="text-sm text-secondary">{t("issue.onlyAdmins")}</p>
          ) : !planAllows ? (
            <div className="flex flex-col gap-2 text-sm">
              <p>{t("issue.planRequired")}</p>
              <div>
                <Link href="/billing" className={linkClass}>
                  {t("issue.upgrade")}
                </Link>
              </div>
            </div>
          ) : (
            <form action={issueVsmeAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="year" value={year} />
              <div className="w-56">
                <Field label={t("issue.language")}>
                  <select name="language" defaultValue={locale} className={inputClass}>
                    <option value="bg">{tReports("languages.bg")}</option>
                    <option value="en">{tReports("languages.en")}</option>
                  </select>
                </Field>
              </div>
              <SubmitButton disabled={!readiness.ready || !approval.issueAllowed}>
                {t("issue.action", { year })}
              </SubmitButton>
            </form>
          )}
          {mayIssue && planAllows && !approval.issueAllowed ? (
            <p className="text-sm text-secondary">{tReports("issue.needsApproval")}</p>
          ) : null}
        </CardBody>
      </Card>

      {required && planAllows ? (
        <ApprovalCard
          kind="vsme_basic"
          year={year}
          locale={locale}
          view={approval}
          latest={latest}
          query={query}
        />
      ) : null}

      <Card>
        <CardHeader title={t("list.title")} />
        <CardBody className="flex flex-col gap-3">
          <p className="text-sm text-secondary">{t("list.intro")}</p>
          <ReportTable
            reports={reports}
            locale={locale}
            mayRevoke={can(active.role, "reports.revoke")}
            back="/reports/vsme"
            empty={t("list.empty")}
            xlsx
          />
        </CardBody>
      </Card>
    </>
  );
}
