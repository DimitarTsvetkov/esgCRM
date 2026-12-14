import { getSection, isRequired, sectionProgress, VS_2026 } from "@esg/catalogue";
import { formatDate, formatNumber, type Locale } from "@esg/i18n";
import { Card, CardBody, CardHeader } from "@esg/ui";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import {
  isSmall,
  loadAnswers,
  loadEvidence,
  loadOrgFacts,
  loadSuggestions,
  questionnaireYear,
} from "@/lib/questionnaire";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { deleteEvidence } from "../actions";
import { EvidenceUpload } from "./evidence";
import { DatapointField } from "./fields";

const linkClass = "text-sm font-medium text-brand-600 underline-offset-4 hover:underline";

export default async function QuestionnaireSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; section: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { locale: rawLocale, section: code } = await params;
  const locale = rawLocale as Locale;
  const section = getSection(code);
  if (!section) notFound();
  const query = await searchParams;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const editable = canEdit(active, "questionnaire");
  const t = await getTranslations("questionnaire");
  const supabase = await createClient();
  const org = active.organizationId;

  const facts = await loadOrgFacts(supabase, org);
  const { year } = questionnaireYear(query.year, facts.reportingYear);
  const answers = await loadAnswers(supabase, org, year);
  const small = isSmall(answers, facts);
  const needsSuggestions = section.datapoints.some((d) => d.prefill);
  const suggestions = needsSuggestions
    ? await loadSuggestions(supabase, org, year, locale, answers)
    : {};
  const files = await loadEvidence(supabase, org, year, section.code);
  const progress = sectionProgress(section, answers, { small });

  const index = VS_2026.sections.findIndex((s) => s.code === section.code);
  const prev = VS_2026.sections[index - 1];
  const next = VS_2026.sections[index + 1];
  const title = (s: typeof section) => (locale === "bg" ? s.title_bg : s.title_en);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/questionnaire?year=${year}`}
          className={`${linkClass} inline-flex items-center gap-1`}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {t("back")}
        </Link>
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold">
            {section.code} · {title(section)}
          </h1>
          <p className="text-secondary">{locale === "bg" ? section.intro_bg : section.intro_en}</p>
          <p className="text-sm text-secondary">
            {t("sectionMeta", {
              year,
              para: section.para,
              done: progress.done,
              required: progress.required,
            })}
          </p>
          {!editable ? <p className="text-sm text-secondary">{t("readOnly")}</p> : null}
        </header>
      </div>

      {section.datapoints.map((dp) => {
        const answer = answers.get(dp.code);
        const requirement = isRequired(dp, { small })
          ? "required"
          : dp.smallVoluntary && small
            ? "smallVoluntary"
            : "optional";
        return (
          <Card key={dp.code}>
            <CardBody>
              <DatapointField
                dp={dp}
                year={year}
                locale={locale}
                initial={
                  answer
                    ? { status: answer.status, value: answer.value, reason: answer.reason }
                    : null
                }
                suggestion={dp.prefill ? (suggestions[dp.prefill] ?? null) : null}
                editable={editable}
                requirement={requirement}
              />
            </CardBody>
          </Card>
        );
      })}

      <Card aria-labelledby="evidence-heading">
        <CardHeader titleId="evidence-heading" title={t("evidence.title")} />
        <CardBody>
          <p className="mb-3 text-sm text-secondary">{t("evidence.intro")}</p>
          {files.length ? (
            <ul className="mb-4 flex flex-col divide-y divide-border text-sm">
              {files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-3 py-2">
                  <FileText aria-hidden="true" className="size-4 text-secondary" />
                  <a href={`/api/evidence/${f.id}`} className={linkClass}>
                    {f.fileName}
                  </a>
                  <span className="text-secondary">
                    {t("evidence.meta", {
                      size: formatNumber(Math.max(1, Math.round(f.sizeBytes / 1024)), locale),
                      date: formatDate(f.createdAt, locale),
                    })}
                  </span>
                  {editable &&
                  (f.uploadedBy === user.id ||
                    active.role === "owner" ||
                    active.role === "admin") ? (
                    <form action={deleteEvidence} className="ml-auto">
                      <input type="hidden" name="id" value={f.id} />
                      <SubmitButton
                        variant="danger"
                        size="sm"
                        aria-label={t("evidence.removeFile", { name: f.fileName })}
                      >
                        {t("evidence.remove")}
                      </SubmitButton>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-secondary">{t("evidence.none")}</p>
          )}
          {editable ? <EvidenceUpload section={section.code} year={year} /> : null}
        </CardBody>
      </Card>

      <nav aria-label={t("sectionNav")} className="flex flex-wrap justify-between gap-3">
        {prev ? (
          <Link
            href={`/questionnaire/${prev.code}?year=${year}`}
            className={`${linkClass} inline-flex items-center gap-1`}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            {prev.code} · {title(prev)}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={`/questionnaire/${next.code}?year=${year}`}
            className={`${linkClass} inline-flex items-center gap-1`}
          >
            {next.code} · {title(next)}
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </nav>
    </>
  );
}
