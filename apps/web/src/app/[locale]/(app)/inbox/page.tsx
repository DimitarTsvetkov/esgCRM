import { formatDate, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { listInbox } from "@/lib/requests";
import { partnerWorkspaces } from "@/lib/features";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayInSofia } from "../crm/task-list";
import { RequestStatus } from "../requests/request-card";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function InboxPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  if (!partnerWorkspaces()) notFound();
  const user = (await getUser())!;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (active?.organizationType !== "sme") notFound();
  const supabase = await createClient();
  const t = await getTranslations("inbox");
  const tReq = await getTranslations("requests");
  const [requests, { data: org }] = await Promise.all([
    listInbox(supabase, active.organizationId),
    supabase.from("organizations").select("eik").eq("id", active.organizationId).maybeSingle(),
  ]);
  const today = todayInSofia();

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {!org?.eik ? (
        <Card>
          <CardBody className="flex flex-col gap-2 text-sm">
            <p>{t("noEik")}</p>
            <div>
              <Link href="/setup/company" className={linkClass}>
                {t("addEik")}
              </Link>
            </div>
          </CardBody>
        </Card>
      ) : null}
      <Card>
        <h2 className="sr-only">{t("listTitle")}</h2>
        {requests.length === 0 ? (
          <CardBody>
            <p className="text-sm text-secondary">{t("empty")}</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-border">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 px-6 py-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Link href={`/inbox/${r.id}`} className="font-medium hover:underline">
                    {r.requesterName}
                  </Link>
                  <p className="text-sm">
                    {tReq("cardTitle", {
                      template: tReq(`templates.${r.template}`),
                      year: r.reportingYear,
                    })}
                  </p>
                  <p className="text-xs text-secondary">
                    {tReq("receivedOn", { date: formatDate(r.createdAt, locale) })}
                    {r.dueDate
                      ? ` · ${tReq("dueOn", { date: formatDate(r.dueDate, locale) })}`
                      : ""}
                  </p>
                </div>
                <RequestStatus status={r.status} due={r.dueDate} today={today} t={tReq} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-sm text-secondary">{t("hint")}</p>
    </>
  );
}
