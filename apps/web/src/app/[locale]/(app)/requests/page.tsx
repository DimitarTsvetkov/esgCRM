import { can } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { loadNames } from "@/lib/crm";
import { requireCrm } from "@/lib/crm-session";
import { accountNames, listSentRequests, sentStatuses } from "@/lib/requests";
import { filterCounts, parseRequestFilter, REQUEST_FILTERS } from "@/lib/requests-core";
import { todayInSofia } from "../crm/task-list";
import { RequestCard } from "./request-card";

export default async function RequestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const filter = parseRequestFilter((await searchParams).status);
  const { active, org, supabase } = await requireCrm();
  const t = await getTranslations("requests");
  const tCrm = await getTranslations("crm");
  const [requests, statuses] = await Promise.all([
    listSentRequests(supabase, org, { filter }),
    sentStatuses(supabase, org),
  ]);
  const counts = filterCounts(statuses);
  const [companies, names] = await Promise.all([
    accountNames(
      supabase,
      requests.map((r) => r.accountId),
    ),
    loadNames(
      supabase,
      requests.map((r) => r.createdBy),
    ),
  ]);
  const today = todayInSofia();
  const editable = can(active.role, "crm.edit");

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <nav aria-label={t("filters.label")} className="flex flex-wrap gap-1 border-b border-border">
        {REQUEST_FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/requests" : `/requests?status=${f}`}
            aria-current={f === filter ? "page" : undefined}
            className={`border-b-2 px-3 py-2 text-sm ${f === filter ? "border-brand-600 font-medium" : "border-transparent text-secondary hover:text-primary"}`}
          >
            {t(`filters.${f}`)} <span className="text-xs text-secondary">({counts[f]})</span>
          </Link>
        ))}
      </nav>
      <Card>
        <h2 className="sr-only">{t(`filters.${filter}`)}</h2>
        {requests.length === 0 ? (
          <CardBody>
            <p className="text-sm text-secondary">
              {counts.all === 0 ? t("emptyAll") : t("emptyFilter")}
            </p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-border">
            {requests.map((r) => (
              <li key={r.id}>
                <RequestCard
                  request={r}
                  locale={locale}
                  today={today}
                  editable={editable}
                  companyName={companies.get(r.accountId) ?? tCrm("unnamed")}
                  senderName={(r.createdBy && names.get(r.createdBy)) || tCrm("unnamed")}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-sm text-secondary">{t("hint")}</p>
    </>
  );
}
