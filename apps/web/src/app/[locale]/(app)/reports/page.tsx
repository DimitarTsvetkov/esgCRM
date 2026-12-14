import { can } from "@esg/auth";
import { canUseFeature } from "@esg/billing";
import { formatDate, formatDateTime, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, PageHeader, StatusBadge, type Status } from "@esg/ui";
import { CheckCircle2, XCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApprovalCard } from "@/components/approval-card";
import { CopyLink } from "@/components/copy-link";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { loadSubscription } from "@/lib/billing";
import { siteUrl } from "@/lib/env";
import { DRAFT_ISSUE, loadLatestApproval, loadRequireApproval } from "@/lib/approvals";
import { approvalContent, approvalView } from "@/lib/approvals-core";
import {
  listReports,
  passportReadiness,
  preparePassport,
  shareablePassports,
} from "@/lib/passport";
import { DEFAULT_EXPIRY, EXPIRY_DAYS, linkState, shareUrl, type LinkState } from "@/lib/share-core";
import { listShareLinks } from "@/lib/share-links";
import type { PreflightKey } from "@/lib/passport-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ReportTable } from "@/components/report-table";
import { ReportTabs } from "@/components/report-tabs";
import { issuePassportAction } from "./actions";
import { revokeShareLink } from "./share-actions";
import { ShareForm } from "./share-form";

const FIX_LINK: Record<PreflightKey, string> = {
  calculation: "/footprint",
  eik: "/setup/company",
  coverage: "/footprint",
};
const LINK_TONE: Record<LinkState, Status> = {
  active: "good",
  expired: "neutral",
  revoked: "critical",
};
const ERRORS = [
  "not_ready",
  "failed",
  "reason",
  "revoke",
  "plan_required",
  "approval_required",
] as const;

export default async function ReportsPage({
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
  const mayIssue = can(active.role, "reports.issue");
  const t = await getTranslations("reports");
  const supabase = await createClient();
  const org = active.organizationId;
  const requested = Number(query.year) || undefined;
  const [{ dashboard, checks, ready }, reports] = await Promise.all([
    passportReadiness(supabase, org, requested),
    listReports(supabase, org),
  ]);
  const year = dashboard?.run.year;
  // Sign-off before issuing (step 2.9), only when the company switched it on.
  const required = await loadRequireApproval(supabase, org);
  const [prepared, latest] =
    required && year
      ? await Promise.all([
          ready ? preparePassport(supabase, org, year) : null,
          loadLatestApproval(supabase, org, "esg_passport", year),
        ])
      : [null, null];
  const approval = approvalView({
    required,
    current: prepared ? approvalContent(prepared.build(DRAFT_ISSUE)) : null,
    latest: latest?.row ?? null,
    userId: user.id,
    role: active.role,
  });
  const mayShare = can(active.role, "reports.share");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const [links, shareable, { subscription }] = mayShare
    ? await Promise.all([
        listShareLinks(supabase, org),
        shareablePassports(supabase, org, today),
        loadSubscription(supabase, org),
      ])
    : [[], [], { subscription: null }];
  const planAllowsShare = canUseFeature(subscription, "shareLinks");
  const tShare = await getTranslations("share");
  const codeOf = new Map(reports.map((r) => [r.id, r]));
  const error = ERRORS.find((e) => e === query.error);
  const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ReportTabs current="passport" />
      {query.issued ? <FormMessage tone="info">{t("issued")}</FormMessage> : null}
      {query.revoked ? <FormMessage tone="info">{t("revoked")}</FormMessage> : null}
      {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}
      {query.linkRevoked ? <FormMessage tone="info">{tShare("revoked")}</FormMessage> : null}

      <Card>
        <CardHeader title={t("issue.title")} />
        <CardBody className="flex flex-col gap-4">
          {dashboard && dashboard.years.length > 1 ? (
            <form method="get" className="flex items-end gap-2">
              <label className="flex flex-col gap-1 text-sm font-medium">
                {t("issue.year")}
                <select
                  name="year"
                  defaultValue={String(year)}
                  className="h-10 rounded-md border border-border bg-surface-1 px-3"
                >
                  {dashboard.years.map((y) => (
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
          ) : null}
          <ul className="flex flex-col gap-2">
            {checks.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-2 text-sm">
                {c.ok ? (
                  <CheckCircle2 aria-hidden="true" className="size-4 text-status-good" />
                ) : (
                  <XCircle aria-hidden="true" className="size-4 text-status-critical" />
                )}
                <span className={c.ok ? "text-primary" : "font-medium text-primary"}>
                  <span className="sr-only">{c.ok ? "✓ " : "✗ "}</span>
                  {t(`issue.checks.${c.key}`)}
                </span>
                {c.ok ? null : (
                  <Link
                    href={
                      c.key === "calculation" || c.key === "coverage"
                        ? `${FIX_LINK[c.key]}${year ? `?year=${year}` : ""}`
                        : FIX_LINK[c.key]
                    }
                    className={linkClass}
                  >
                    {t(`issue.fix.${c.key}`)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {dashboard ? (
            <p className="text-sm text-secondary">
              {t("issue.uses", { date: formatDate(dashboard.run.createdAt, locale) })}
            </p>
          ) : (
            <p className="text-sm text-secondary">{t("issue.noYears")}</p>
          )}
          {!mayIssue ? (
            <p className="text-sm text-secondary">{t("issue.onlyAdmins")}</p>
          ) : year ? (
            <form action={issuePassportAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="year" value={year} />
              <div className="w-56">
                <Field label={t("issue.language")}>
                  <select name="language" defaultValue={locale} className={inputClass}>
                    <option value="bg">{t("languages.bg")}</option>
                    <option value="en">{t("languages.en")}</option>
                  </select>
                </Field>
              </div>
              <SubmitButton disabled={!ready || !approval.issueAllowed}>
                {t("issue.action", { year })}
              </SubmitButton>
            </form>
          ) : null}
          {mayIssue && year && !approval.issueAllowed ? (
            <p className="text-sm text-secondary">{t("issue.needsApproval")}</p>
          ) : null}
        </CardBody>
      </Card>

      {required && year ? (
        <ApprovalCard
          kind="esg_passport"
          year={year}
          locale={locale}
          view={approval}
          latest={latest}
          query={query}
        />
      ) : null}

      <Card>
        <CardHeader title={t("list.title")} />
        <CardBody>
          <ReportTable
            reports={reports}
            locale={locale}
            mayRevoke={can(active.role, "reports.revoke")}
            back="/reports"
            empty={t("list.empty")}
          />
        </CardBody>
      </Card>
      <Card id="share">
        <CardHeader title={tShare("title")} />
        <CardBody className="flex flex-col gap-4">
          <p className="text-sm text-secondary">{tShare("intro")}</p>
          {!mayShare ? (
            <p className="text-sm text-secondary">{tShare("onlyAdmins")}</p>
          ) : !planAllowsShare ? (
            <div className="flex flex-col gap-2 text-sm">
              <p>{tShare("planRequired")}</p>
              <div>
                <Link href="/billing" className={linkClass}>
                  {tShare("upgrade")}
                </Link>
              </div>
            </div>
          ) : shareable.length === 0 ? (
            <p className="text-sm text-secondary">{tShare("noPassport")}</p>
          ) : (
            <ShareForm
              passports={shareable.map((p) => ({
                id: p.id,
                label: tShare("form.passportOption", {
                  year: p.year,
                  version: p.version,
                  code: p.verifyCode,
                  date: formatDate(p.validUntil, locale),
                }),
              }))}
              days={EXPIRY_DAYS}
              defaultDays={DEFAULT_EXPIRY}
            />
          )}
          {mayShare && links.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border border-t border-border">
              {links.map((l) => {
                const state = linkState(l);
                const r = codeOf.get(l.reportId);
                return (
                  <li key={l.id} className="flex flex-col gap-2 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="font-medium break-words">{l.label}</p>
                        <p className="text-xs text-secondary">
                          {r
                            ? tShare("passportLine", {
                                year: r.period_from.slice(0, 4),
                                version: r.version,
                                code: r.verify_code,
                              })
                            : null}
                          {" · "}
                          {state === "revoked"
                            ? tShare("revokedOn", { date: formatDate(l.revokedAt!, locale) })
                            : state === "expired"
                              ? tShare("expiredOn", { date: formatDate(l.expiresAt, locale) })
                              : tShare("openUntil", { date: formatDate(l.expiresAt, locale) })}
                        </p>
                        <p className="text-xs text-secondary">
                          {l.views === 0
                            ? tShare("notOpened")
                            : tShare("views", {
                                count: l.views,
                                date: formatDateTime(l.lastViewedAt!, locale),
                              })}
                        </p>
                      </div>
                      <StatusBadge status={LINK_TONE[state]}>
                        {tShare(`state.${state}`)}
                      </StatusBadge>
                    </div>
                    {state === "active" ? (
                      <>
                        <CopyLink
                          url={shareUrl(siteUrl(), locale, l.token)}
                          label={tShare("linkFor", { label: l.label })}
                        />
                        <form action={revokeShareLink}>
                          <input type="hidden" name="locale" value={locale} />
                          <input type="hidden" name="id" value={l.id} />
                          <Button type="submit" variant="ghost" size="sm">
                            {tShare("revoke")}
                          </Button>
                        </form>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
