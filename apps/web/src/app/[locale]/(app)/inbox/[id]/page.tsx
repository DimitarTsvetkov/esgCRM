import { can } from "@esg/auth";
import { formatDate, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { isUuid } from "@/lib/crm-core";
import { shareablePassports } from "@/lib/passport";
import { loadRequest } from "@/lib/requests";
import { OPEN_STATUSES } from "@/lib/requests-core";
import { partnerWorkspaces } from "@/lib/features";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayInSofia } from "../../crm/task-list";
import { RequestStatus, SubmissionSummary } from "../../requests/request-card";
import { DeclineForm, StartForm, SubmitForm } from "../forms";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function InboxRequestPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale: l, id } = await params;
  const locale = l as Locale;
  if (!isUuid(id)) notFound();
  if (!partnerWorkspaces()) notFound();
  const user = (await getUser())!;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (active?.organizationType !== "sme") notFound();
  const supabase = await createClient();
  let request = await loadRequest(supabase, id);
  if (!request || request.recipientOrgId !== active.organizationId) notFound();
  // Opening the request tells the requester it was seen (once; later views change nothing).
  // The new status comes from the call itself: a second identical read in the same render
  // would be served from Next's request cache.
  if (request.status === "sent") {
    const { data: status } = await supabase.rpc("respond_to_data_request", {
      request: id,
      action: "open",
    });
    if (status === "opened") request = { ...request, status: "opened" };
  }
  const t = await getTranslations("inbox");
  const tReq = await getTranslations("requests");
  const today = todayInSofia();
  const canShare = can(active.role, "requests.share");
  const answerable = OPEN_STATUSES.includes(request.status) || request.status === "rejected";
  const passports =
    answerable && canShare ? await shareablePassports(supabase, active.organizationId, today) : [];

  return (
    <>
      <PageHeader
        title={t("detailTitle", { name: request.requesterName })}
        description={tReq("cardTitle", {
          template: tReq(`templates.${request.template}`),
          year: request.reportingYear,
        })}
        action={
          <Link href="/inbox" className={linkClass}>
            {t("back")}
          </Link>
        }
      />

      <Card>
        <CardBody className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-secondary">
              {tReq("receivedOn", { date: formatDate(request.createdAt, locale) })}
              {request.dueDate
                ? ` · ${tReq("dueOn", { date: formatDate(request.dueDate, locale) })}`
                : ""}
            </p>
            <RequestStatus status={request.status} due={request.dueDate} today={today} t={tReq} />
          </div>
          {request.message ? (
            <blockquote className="whitespace-pre-wrap break-words border-l-2 border-border-strong pl-3 text-sm">
              {request.message}
            </blockquote>
          ) : null}
          <div className="flex flex-col gap-1 text-sm">
            <h2 className="font-semibold">{t("asked")}</h2>
            <p>{t(`templateInfo.${request.template}`)}</p>
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <h2 className="font-semibold">{t("shared.title")}</h2>
            <ul className="list-disc pl-5">
              <li>{t("shared.passport")}</li>
              <li>{t("shared.score")}</li>
            </ul>
            <p className="text-secondary">{t("shared.notShared")}</p>
          </div>
        </CardBody>
      </Card>

      {request.status === "rejected" && request.responseNote ? (
        <Card>
          <CardBody className="flex flex-col gap-1 text-sm">
            <h2 className="font-semibold">{t("rejected.title")}</h2>
            <p className="whitespace-pre-wrap break-words">{request.responseNote}</p>
            <p className="text-secondary">{t("rejected.hint")}</p>
          </CardBody>
        </Card>
      ) : null}

      {request.status === "declined" && request.responseNote ? (
        <Card>
          <CardBody className="text-sm">
            <span className="font-medium">{t("declinedReason")}</span> {request.responseNote}
          </CardBody>
        </Card>
      ) : null}

      {request.submission && ["submitted", "accepted"].includes(request.status) ? (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">
              {request.status === "accepted" ? t("acceptedTitle") : t("submittedTitle")}
            </h2>
            <SubmissionSummary
              submission={request.submission}
              reportId={request.sharedReportId}
              locale={locale}
              t={tReq}
            />
          </CardBody>
        </Card>
      ) : null}

      {answerable ? (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <h2 className="text-base font-semibold">{t("answer.title")}</h2>
            {request.status === "opened" ? <StartForm id={request.id} /> : null}
            {!canShare ? (
              <p className="text-sm text-secondary">{t("answer.ownersOnly")}</p>
            ) : passports.length === 0 ? (
              <div className="flex flex-col gap-2 text-sm">
                <p>{t("answer.noPassport")}</p>
                <div>
                  <Link href="/reports" className={linkClass}>
                    {t("answer.issuePassport")}
                  </Link>
                </div>
              </div>
            ) : (
              <SubmitForm
                id={request.id}
                year={request.reportingYear}
                passports={passports.map((p) => ({
                  id: p.id,
                  year: p.year,
                  label: t("answer.passportOption", {
                    year: p.year,
                    version: p.version,
                    code: p.verifyCode,
                    date: formatDate(p.validUntil, locale),
                  }),
                }))}
              />
            )}
            {canShare && request.status !== "rejected" ? <DeclineForm id={request.id} /> : null}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
