import { formatDate, formatEmissions, formatNumber, type Locale } from "@esg/i18n";
import { StatusBadge } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { siteUrl } from "@/lib/env";
import {
  isRequestOverdue,
  OPEN_STATUSES,
  requestLink,
  statusTone,
  type Submission,
} from "@/lib/requests-core";
import type { RequestRow } from "@/lib/requests";
import { CopyLink } from "@/components/copy-link";
import { DecideForms } from "./forms";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

type T = Awaited<ReturnType<typeof getTranslations<"requests">>>;

export function RequestStatus({
  status,
  due,
  today,
  t,
}: {
  status: RequestRow["status"];
  due: string | null;
  today: string;
  t: T;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      <StatusBadge status={statusTone(status)}>{t(`status.${status}`)}</StatusBadge>
      {isRequestOverdue(due, status, today) ? (
        <StatusBadge status="serious">{t("overdue")}</StatusBadge>
      ) : null}
    </span>
  );
}

/** What the company shared: frozen figures plus links to the passport itself. */
export function SubmissionSummary({
  submission,
  reportId,
  locale,
  t,
}: {
  submission: Submission;
  reportId: string | null;
  locale: Locale;
  t: T;
}) {
  const em = (kg: string | null) => (kg == null ? "—" : formatEmissions(kg, locale));
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4 text-sm">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        <Fact label={t("summary.total")} value={em(submission.totalKg)} />
        <Fact label={t("summary.scope1")} value={em(submission.scope1Kg)} />
        <Fact label={t("summary.scope2")} value={em(submission.scope2Kg)} />
        <Fact label={t("summary.scope3")} value={em(submission.scope3Kg)} />
        <Fact
          label={t("summary.score")}
          value={
            submission.score == null
              ? t("summary.noScore")
              : submission.preliminary
                ? t("summary.scorePreliminary", scoreArgs(submission, locale))
                : t("summary.scoreValue", scoreArgs(submission, locale))
          }
        />
        <Fact
          label={t("summary.completeness")}
          value={
            submission.completeness == null
              ? "—"
              : `${formatNumber(submission.completeness, locale, { maximumFractionDigits: 0 })}%`
          }
        />
        <Fact label={t("summary.year")} value={String(submission.year)} />
        <Fact label={t("summary.validUntil")} value={formatDate(submission.validUntil, locale)} />
      </dl>
      {submission.preliminary ? (
        <p className="text-xs text-secondary">{t("summary.preliminary")}</p>
      ) : null}
      <p className="text-xs text-secondary">
        {t("summary.method", { version: submission.methodology })}{" "}
        <Link href="/methodology" className="underline underline-offset-4">
          {t("summary.methodLink")}
        </Link>
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {reportId ? (
          <>
            <a href={`/api/reports/${reportId}/pdf?locale=bg`} className={linkClass}>
              {t("summary.pdfBg")}
            </a>
            <a href={`/api/reports/${reportId}/pdf?locale=en`} className={linkClass}>
              {t("summary.pdfEn")}
            </a>
          </>
        ) : null}
        <Link href={`/v/${submission.reportCode}`} className={linkClass}>
          {t("summary.check", { code: submission.reportCode })}
        </Link>
      </div>
    </div>
  );
}

const scoreArgs = (s: Submission, locale: Locale) => ({
  score: s.score == null ? "—" : formatNumber(s.score, locale, { maximumFractionDigits: 0 }),
  band: s.band ?? "—",
});

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-secondary">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

/** One request as the requester sees it, with the actions that fit its status. */
export async function RequestCard({
  request: r,
  locale,
  today,
  editable,
  companyName,
  senderName,
}: {
  request: RequestRow;
  locale: Locale;
  today: string;
  editable: boolean;
  /** Shown (as a link to the company) on the requests page; left out on the company's page. */
  companyName?: string;
  senderName: string;
}) {
  const t = await getTranslations("requests");
  const open = OPEN_STATUSES.includes(r.status);
  return (
    <article className="flex flex-col gap-3 px-6 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          {companyName ? (
            <h3 className="font-medium">
              <Link href={`/crm/${r.accountId}?tab=requests`} className="hover:underline">
                {companyName}
              </Link>
            </h3>
          ) : null}
          <p className={companyName ? "text-sm" : "font-medium"}>
            {t("cardTitle", { template: t(`templates.${r.template}`), year: r.reportingYear })}
          </p>
          <p className="text-xs text-secondary">
            {t("sentBy", { name: senderName, date: formatDate(r.createdAt, locale) })}
            {r.dueDate ? ` · ${t("dueOn", { date: formatDate(r.dueDate, locale) })}` : ""}
          </p>
        </div>
        <RequestStatus status={r.status} due={r.dueDate} today={today} t={t} />
      </div>

      {r.message ? (
        <p className="whitespace-pre-wrap break-words text-sm text-secondary">{r.message}</p>
      ) : null}

      {open ? (
        r.recipientOrgId ? (
          <p className="text-sm">{t("delivered")}</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm">{t("link.intro")}</p>
            <CopyLink url={requestLink(siteUrl(), locale, r.token)} />
          </div>
        )
      ) : null}

      {r.status === "declined" && r.responseNote ? (
        <p className="text-sm">
          <span className="font-medium">{t("declinedReason")}</span> {r.responseNote}
        </p>
      ) : null}
      {r.status === "rejected" && r.responseNote ? (
        <p className="text-sm">
          <span className="font-medium">{t("yourReason")}</span> {r.responseNote}
        </p>
      ) : null}

      {r.submission && ["submitted", "accepted", "rejected"].includes(r.status) ? (
        <SubmissionSummary
          submission={r.submission}
          reportId={r.sharedReportId}
          locale={locale}
          t={t}
        />
      ) : null}

      {editable && r.status === "submitted" ? (
        <DecideForms id={r.id} accountId={r.accountId} mode="review" />
      ) : null}
      {editable && open ? <DecideForms id={r.id} accountId={r.accountId} mode="withdraw" /> : null}
    </article>
  );
}
