import { sectionProgress, VS_2026 } from "@esg/catalogue";
import type { Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader, StatusBadge } from "@esg/ui";
import { ChevronRight, Paperclip } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  evidenceCounts,
  isSmall,
  loadAnswers,
  loadOrgFacts,
  questionnaireYear,
} from "@/lib/questionnaire";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function QuestionnairePage({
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
  const t = await getTranslations("questionnaire");
  const supabase = await createClient();
  const org = active.organizationId;

  const facts = await loadOrgFacts(supabase, org);
  const { year, years } = questionnaireYear(query.year, facts.reportingYear);
  const answers = await loadAnswers(supabase, org, year);
  const small = isSmall(answers, facts);
  const files = await evidenceCounts(supabase, org, year);

  const rows = VS_2026.sections.map((section) => ({
    section,
    progress: sectionProgress(section, answers, { small }),
  }));
  const required = rows.reduce((n, r) => n + r.progress.required, 0);
  const done = rows.reduce((n, r) => n + r.progress.done, 0);
  const percent = required ? Math.round((done / required) * 100) : 100;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        action={
          <form method="get" className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t("year")}</span>
              <select
                name="year"
                defaultValue={String(year)}
                className="h-10 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 text-sm"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="h-10 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 text-sm hover:bg-surface-2"
            >
              {t("show")}
            </button>
          </form>
        }
      />

      <Card>
        <CardBody>
          <h2 className="text-base font-semibold">{t("progress.title", { year })}</h2>
          <div
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label={t("progress.title", { year })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="h-full bg-brand-600" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2 text-sm text-secondary">
            {t("progress.summary", { done, required, percent })}
          </p>
          {small ? <p className="mt-2 text-sm text-secondary">{t("smallRelief")}</p> : null}
          <p className="mt-2 text-xs text-secondary">{t("source")}</p>
        </CardBody>
      </Card>

      <Card aria-labelledby="sections-heading">
        <h2 id="sections-heading" className="sr-only">
          {t("sections")}
        </h2>
        <ul className="divide-y divide-border">
          {rows.map(({ section, progress }) => {
            const complete = progress.done === progress.required;
            const started = progress.done > 0 || progress.drafts > 0;
            const status = complete && started ? "good" : started ? "warning" : "neutral";
            const evidence = files.get(section.code) ?? 0;
            return (
              <li key={section.code}>
                <Link
                  href={`/questionnaire/${section.code}?year=${year}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4 hover:bg-surface-2 focus-visible:bg-surface-2"
                >
                  <span className="w-10 font-semibold text-secondary">{section.code}</span>
                  <span className="min-w-48 flex-1 font-medium">
                    {locale === "bg" ? section.title_bg : section.title_en}
                  </span>
                  {evidence > 0 ? (
                    <span className="flex items-center gap-1 text-xs text-secondary">
                      <Paperclip aria-hidden="true" className="size-3.5" />
                      {t("evidenceCount", { count: evidence })}
                    </span>
                  ) : null}
                  <StatusBadge status={status}>
                    {progress.required === 0
                      ? started
                        ? t("state.started")
                        : t("state.optional")
                      : t("state.count", { done: progress.done, required: progress.required })}
                  </StatusBadge>
                  <ChevronRight aria-hidden="true" className="size-4 text-secondary" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
