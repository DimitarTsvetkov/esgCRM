import { getSection } from "@esg/catalogue";
import { METHODOLOGY_VERSION, PILLAR_WEIGHTS, type Pillar, type RuleState } from "@esg/calc";
import { formatNumber, type Locale } from "@esg/i18n";
import { Badge, Card, CardBody, PageHeader, StatusBadge, type Status } from "@esg/ui";
import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { loadScore } from "@/lib/score";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";
const PILLARS: readonly Pillar[] = ["E", "S", "G"];

const STATE_STATUS: Record<RuleState, Status> = {
  earned: "good",
  partial: "warning",
  not_earned: "serious",
  not_applicable: "neutral",
  missing: "neutral",
  later: "neutral",
};

const COUNTED = new Set<RuleState>(["earned", "partial", "not_earned"]);

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div className="h-full rounded-full bg-brand-600" style={{ width: `${value}%` }} />
    </div>
  );
}

export default async function ScorePage({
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
  const t = await getTranslations("score");
  const supabase = await createClient();
  const { year, years, result } = await loadScore(supabase, active.organizationId, query.year);
  const sectionTitle = (code: string) => {
    const s = getSection(code);
    return s ? `${code} ${locale === "bg" ? s.title_bg : s.title_en}` : code;
  };
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 1 });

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

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{t("total")}</h2>
            {result.total === null ? (
              <>
                <p className="text-2xl font-semibold">{t("noScore")}</p>
                <p className="text-sm text-secondary">{t("noScoreHelp")}</p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-3" data-testid="score-total">
                  <span className="text-5xl font-semibold tabular-nums">{result.total}</span>
                  <span className="text-sm text-secondary">{t("outOf")}</span>
                  <Badge className="border-brand-600 text-base">
                    {t("band", { band: result.band! })}
                  </Badge>
                </div>
                {result.answeredTotal !== null && result.answeredTotal !== result.total ? (
                  <p className="text-sm text-secondary">
                    {t("answeredOnly", { score: result.answeredTotal })}
                  </p>
                ) : null}
                {result.preliminary ? (
                  <div className="flex flex-col gap-1">
                    <span>
                      <StatusBadge status="warning">{t("preliminary")}</StatusBadge>
                    </span>
                    <p className="text-sm text-secondary">{t("preliminaryHelp")}</p>
                  </div>
                ) : null}
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{t("completeness")}</h2>
            <p className="text-5xl font-semibold tabular-nums" data-testid="score-completeness">
              {t("completenessValue", { percent: result.completeness.percent })}
            </p>
            <Meter label={t("completeness")} value={result.completeness.percent} />
            <p className="text-sm text-secondary">{t("completenessHelp")}</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody className="flex flex-col gap-4">
          <h2 className="text-base font-semibold">{t("pillars.title")}</h2>
          <ul className="flex flex-col gap-4">
            {PILLARS.map((p) => {
              const ps = result.pillars[p];
              return (
                <li key={p} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      {p} · {t(`pillars.${p}`)}{" "}
                      <span className="text-xs font-normal text-secondary">
                        ({t("pillars.weight", { weight: Math.round(PILLAR_WEIGHTS[p] * 100) })})
                      </span>
                    </span>
                    <span className="text-sm tabular-nums">
                      {ps.score === null ? (
                        <span className="text-secondary">{t("pillars.noData")}</span>
                      ) : (
                        <>
                          <span className="font-semibold">{ps.score}</span>
                          <span className="text-secondary">
                            {" "}
                            ·{" "}
                            {t("pillars.points", {
                              earned: num(ps.earned),
                              possible: ps.possible,
                            })}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                  <Meter label={t(`pillars.${p}`)} value={ps.score ?? 0} />
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("improve.title")}</h2>
          {result.improvements.length === 0 ? (
            <p className="text-sm text-secondary">{t("improve.none")}</p>
          ) : (
            <ol className="flex flex-col divide-y divide-border">
              {result.improvements.map((imp) => (
                <li
                  key={imp.ruleId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-56 flex-1">
                    <p className="font-medium">{t(`rules.${imp.ruleId}.name`)}</p>
                    <p className="text-sm text-secondary">{t(`rules.${imp.ruleId}.how`)}</p>
                  </div>
                  <span className="text-sm tabular-nums text-secondary">
                    {t("improve.gain", { gain: num(imp.gain) })}
                  </span>
                  {imp.section === "plan" ? (
                    <Link href="/plan" className={`${linkClass} inline-flex items-center gap-1`}>
                      {t("improve.openPlan")}
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  ) : imp.section ? (
                    <Link
                      href={`/questionnaire/${imp.section}?year=${year}`}
                      className={`${linkClass} inline-flex items-center gap-1`}
                    >
                      {t("improve.open", { section: imp.section })}
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("sectionsTitle")}</h2>
          <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {result.completeness.sections.map((s) => (
              <li key={s.code} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <Link href={`/questionnaire/${s.code}?year=${year}`} className="hover:underline">
                    {sectionTitle(s.code)}
                  </Link>
                  <span className="shrink-0 tabular-nums text-secondary">
                    {s.percent === null ? t("sectionNone") : `${s.percent}%`}
                  </span>
                </div>
                {s.percent === null ? null : (
                  <Meter label={sectionTitle(s.code)} value={s.percent} />
                )}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-4">
          <h2 className="text-base font-semibold">{t("breakdown.title")}</h2>
          {PILLARS.map((p) => (
            <div key={p} className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="pb-2 text-left font-medium">
                  {p} · {t(`pillars.${p}`)}
                </caption>
                <thead>
                  <tr className="border-b border-border text-left text-secondary">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t("breakdown.rule")}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t("breakdown.status")}
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      {t("breakdown.points")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.rules
                    .filter((r) => r.pillar === p)
                    .map((r) => (
                      <tr key={r.id} className="border-b border-border last:border-0">
                        <th scope="row" className="py-2 pr-3 text-left font-normal">
                          <span className="font-medium">{t(`rules.${r.id}.name`)}</span>
                          <span className="block text-xs text-secondary">
                            {t(`rules.${r.id}.basis`)}
                          </span>
                        </th>
                        <td className="py-2 pr-3">
                          <StatusBadge status={STATE_STATUS[r.state]}>
                            {t(`state.${r.state}`)}
                          </StatusBadge>
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {COUNTED.has(r.state) ? num(r.earned) : "—"} / {r.points}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="flex flex-col gap-2">
        <p className="text-sm text-secondary">{t("disclaimer")}</p>
        <Link href="/methodology" className={linkClass}>
          {t("methodologyLink", { version: METHODOLOGY_VERSION })}
        </Link>
      </div>
    </>
  );
}
