import { getCategory } from "@esg/factors/taxonomy";
import { formatDate, formatMoney, formatNumber, formatPercent, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, EmptyState, KpiTile, PageHeader } from "@esg/ui";
import {
  ChartCard,
  emissionsText,
  QualityMix,
  SCOPE_COLORS,
  ScopeDonut,
  StackedMonthly,
  TopCategories,
} from "@esg/ui/charts";
import { Footprints, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { loadDashboard, type Dashboard } from "@/lib/dashboard";
import { relativeChange } from "@/lib/dashboard-core";
import { loadProfile } from "@/lib/profile";
import { loadScore } from "@/lib/score";
import { profileCompleteness } from "@/lib/profile-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function DashboardPage({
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
  const t = await getTranslations("dashboard");
  const tRoles = await getTranslations("roles");
  const tTransactions = await getTranslations("transactions");
  const name = (user.user_metadata?.full_name as string | undefined) ?? null;
  const isSme = active.organizationType === "sme";
  const loaded = isSme ? await loadProfile(active.organizationId) : null;
  const percent = loaded ? profileCompleteness(loaded.profile) : null;
  const supabase = await createClient();
  const { count: transactionCount } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", active.organizationId);
  const { count: reviewCount } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", active.organizationId)
    .eq("categorization_status", "needs_review")
    .eq("excluded", false);
  const dashboard = isSme
    ? await loadDashboard(supabase, active.organizationId, Number(query.year) || undefined)
    : null;
  const score = isSme
    ? (await loadScore(supabase, active.organizationId, query.year)).result
    : null;
  const tScore = await getTranslations("score");

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("yourRole", {
          organization: active.organizationName,
          role: tRoles(active.role),
        })}
      />
      {!dashboard && (
        <Card>
          <CardBody>
            <p className="text-lg font-medium">
              {name ? t("welcome", { name }) : t("welcomeNoName")}
            </p>
          </CardBody>
        </Card>
      )}
      {reviewCount ? (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{t("review.title")}</h2>
              <p className="text-sm text-secondary">{t("review.text", { count: reviewCount })}</p>
            </div>
            <Link href="/review" className={linkClass}>
              {t("review.action")}
            </Link>
          </CardBody>
        </Card>
      ) : null}
      {score ? (
        <section aria-label={t("kpi.score")} className="grid gap-4 sm:grid-cols-2">
          <KpiTile
            label={t("kpi.score")}
            value={
              score.total === null
                ? tScore("noScore")
                : `${score.total} ${tScore("outOf")} · ${tScore("band", { band: score.band! })}`
            }
            hint={score.preliminary && score.total !== null ? tScore("preliminary") : undefined}
          />
          <KpiTile
            label={t("kpi.completeness")}
            value={tScore("completenessValue", { percent: score.completeness.percent })}
          />
          <Link href="/score" className={`sm:col-span-2 ${linkClass}`}>
            {t("scoreLink")}
          </Link>
        </section>
      ) : null}
      {dashboard ? (
        <FootprintSection dashboard={dashboard} locale={locale} />
      ) : isSme && transactionCount ? (
        <EmptyState
          icon={Footprints}
          title={t("noRun.title")}
          description={t("noRun.description")}
          action={
            <Link href="/footprint" className={linkClass}>
              {t("noRun.action")}
            </Link>
          }
        />
      ) : null}
      {percent !== null && (
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">{t("profile.title")}</h2>
            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label={t("profile.title")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className="h-full bg-brand-600" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-2 text-sm text-secondary">
              {percent === 100 ? t("profile.done") : t("profile.complete", { percent })}
            </p>
            <Link href="/setup" className={`mt-3 inline-block ${linkClass}`}>
              {percent === 100 ? t("profile.edit") : t("profile.continue")}
            </Link>
          </CardBody>
        </Card>
      )}
      {transactionCount ? (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium">{tTransactions("count", { count: transactionCount })}</p>
            <Link href="/transactions" className={linkClass}>
              {tTransactions("title")}
            </Link>
          </CardBody>
        </Card>
      ) : (
        <EmptyState
          icon={Upload}
          title={t("empty.title")}
          description={t("empty.description")}
          action={
            <Link href="/imports" className={linkClass}>
              {t("empty.action")}
            </Link>
          }
        />
      )}
    </>
  );
}

async function FootprintSection({ dashboard, locale }: { dashboard: Dashboard; locale: Locale }) {
  const t = await getTranslations("dashboard");
  const { run, previous, summary, intensity, years } = dashboard;
  const year = run.year;
  // Under 10 t every figure is shown in kilograms, so small categories do not read as "0 t".
  const unit = run.total < 10_000 ? ("kg" as const) : ("t" as const);
  const em = (kg: number) => emissionsText(kg, locale, unit);
  const share = (kg: number, total: number) =>
    formatPercent(total > 0 ? kg / total : 0, locale, { maximumFractionDigits: 0 });

  // Lower is better: "−12% спрямо 2025". A typographic minus, never a hyphen.
  const delta = (current: number, before: number | undefined) => {
    const ratio = relativeChange(current, previous ? before : null);
    if (ratio === null) return null;
    const sign = ratio > 0.0005 ? "+" : ratio < -0.0005 ? "−" : "";
    const change = `${sign}${formatPercent(Math.abs(ratio), locale, { maximumFractionDigits: 0 })}`;
    return { ratio, text: t("kpi.delta", { change, year: year - 1 }) };
  };
  const scopeLabels = {
    1: t("charts.scope", { scope: 1 }),
    2: t("charts.scope", { scope: 2 }),
    3: t("charts.scope", { scope: 3 }),
  } as const;
  const scope2 = run.scope2Location;
  const intensityHints = [
    intensity.perEmployee !== null
      ? t("kpi.perEmployee", { value: em(intensity.perEmployee) })
      : null,
    intensity.perMillionEur !== null
      ? t("kpi.perRevenue", { value: em(intensity.perMillionEur) })
      : null,
  ].filter(Boolean);
  const cardLabels = {
    showTable: t("charts.showTable"),
    showChart: t("charts.showChart"),
    download: t("charts.download"),
    methodology: t("charts.methodology"),
    table: t("charts.table"),
  };

  // Scope donut
  const slices = ([1, 2, 3] as const).map((scope) => ({
    scope,
    label: scopeLabels[scope],
    kg: scope === 1 ? run.scope1 : scope === 2 ? scope2 : run.scope3,
  }));
  const scopeTable = {
    columns: [t("charts.scopeColumn"), t("charts.emissions"), t("charts.share")],
    rows: [
      ...slices.map((s) => [s.label, em(s.kg), share(s.kg, run.total)]),
      [t("charts.total"), em(run.total), share(run.total, run.total)],
    ],
  };

  // Months
  // bg-BG "short" months come out as numbers in Node's ICU, so the axis uses the first three
  // letters of the full name (яну, фев...) and the table the full name.
  const monthLong = new Intl.DateTimeFormat(locale === "bg" ? "bg-BG" : "en-GB", {
    month: "long",
    timeZone: "UTC",
  });
  const longNames = summary.months.map((m) =>
    monthLong.format(new Date(Date.UTC(year, m.month - 1, 1))),
  );
  const months = summary.months.map((m, i) => ({
    label: longNames[i]!.slice(0, 3),
    s1: m.s1,
    s2: m.s2,
    s3: m.s3,
  }));
  const monthTable = {
    columns: [
      t("charts.monthly.month"),
      scopeLabels[1],
      scopeLabels[2],
      scopeLabels[3],
      t("charts.total"),
    ],
    rows: months.map((m, i) => [
      longNames[i]!,
      em(m.s1),
      em(m.s2),
      em(m.s3),
      em(m.s1 + m.s2 + m.s3),
    ]),
  };
  const anyMonth = months.some((m) => m.s1 + m.s2 + m.s3 > 0);

  // Categories
  const bars = summary.categories.map((c) => {
    const cat = c.code ? getCategory(c.code) : undefined;
    return {
      label: c.code
        ? cat
          ? locale === "bg"
            ? cat.nameBg
            : cat.nameEn
          : c.code
        : t("charts.other", { count: c.count }),
      scope: c.scope,
      kg: c.kg,
    };
  });
  const barsTotal = bars.reduce((a, b) => a + b.kg, 0);
  const categoryTable = {
    columns: [
      t("charts.top.category"),
      t("charts.scopeColumn"),
      t("charts.emissions"),
      t("charts.share"),
    ],
    rows: bars.map((b) => [
      b.label,
      b.scope ? String(b.scope) : "—",
      em(b.kg),
      share(b.kg, barsTotal),
    ]),
  };

  // Measurement method
  const quality = [
    {
      key: "activity" as const,
      label: t("charts.quality.activity"),
      kg: summary.quality.activityKg,
    },
    { key: "spend" as const, label: t("charts.quality.spend"), kg: summary.quality.spendKg },
  ];
  const qualityTotal = quality.reduce((a, q) => a + q.kg, 0);
  const qualityTable = {
    columns: [t("charts.quality.method"), t("charts.emissions"), t("charts.share")],
    rows: quality.map((q) => [q.label, em(q.kg), share(q.kg, qualityTotal)]),
  };

  const { counted, notCounted, notCountedEur } = summary.completeness;
  const lineTotal = counted + notCounted;
  const countedPercent = lineTotal > 0 ? Math.round((counted / lineTotal) * 100) : 100;

  return (
    <section aria-labelledby="footprint-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="footprint-heading" className="text-xl font-semibold">
            {t("footprintTitle", { year })}
          </h2>
          <p className="text-sm text-secondary">
            {t("calculatedOn", { date: formatDate(run.createdAt, locale, "long") })}
          </p>
        </div>
        {years.length > 1 ? (
          <form className="flex items-end gap-2" method="get">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-secondary">{t("year")}</span>
              <select
                name="year"
                defaultValue={year}
                className="h-9 rounded-md border border-border bg-surface-1 px-2 text-sm"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="secondary" size="sm">
              {t("show")}
            </Button>
          </form>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label={t("kpi.total")}
          value={em(run.total)}
          delta={delta(run.total, previous?.total)}
          hint={
            intensityHints.length
              ? intensityHints.join(" · ")
              : previous
                ? undefined
                : t("kpi.noPrevious", { year: year - 1 })
          }
        />
        <KpiTile
          label={t("kpi.scope1")}
          accent={SCOPE_COLORS[1]}
          value={em(run.scope1)}
          delta={delta(run.scope1, previous?.scope1)}
        />
        <KpiTile
          label={t("kpi.scope2")}
          accent={SCOPE_COLORS[2]}
          value={em(scope2)}
          delta={delta(scope2, previous?.scope2Location)}
          hint={t("kpi.marketBased", { value: em(run.scope2Market) })}
        />
        <KpiTile
          label={t("kpi.scope3")}
          accent={SCOPE_COLORS[3]}
          value={em(run.scope3)}
          delta={delta(run.scope3, previous?.scope3)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title={t("charts.donut.title")}
          description={t("charts.donut.description")}
          methodology={t("charts.donut.methodology")}
          table={scopeTable}
          fileName={t("charts.donut.file", { year })}
          labels={cardLabels}
          empty={run.total > 0 ? null : t("charts.empty")}
        >
          <ScopeDonut slices={slices} locale={locale} unit={unit} totalLabel={t("charts.total")} />
        </ChartCard>
        <div className="flex flex-col gap-4">
          <Card>
            <CardBody className="flex flex-col gap-3">
              <h2 className="text-base font-semibold">{t("completeness.title")}</h2>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
                role="progressbar"
                aria-label={t("completeness.title")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={countedPercent}
              >
                <div className="h-full bg-brand-600" style={{ width: `${countedPercent}%` }} />
              </div>
              <p className="text-sm text-primary">
                {t("completeness.counted", {
                  counted,
                  total: formatNumber(lineTotal, locale),
                })}
              </p>
              {notCounted > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-secondary">
                    {t("completeness.notCounted", {
                      count: notCounted,
                      amount: formatMoney(notCountedEur, locale),
                    })}
                  </p>
                  <Link href={`/footprint?year=${year}`} className={linkClass}>
                    {t("completeness.action")}
                  </Link>
                </div>
              ) : (
                <p className="text-sm text-secondary">{t("completeness.allCounted")}</p>
              )}
            </CardBody>
          </Card>
          <ChartCard
            title={t("charts.quality.title")}
            description={t("charts.quality.description")}
            methodology={t("charts.quality.methodology")}
            table={qualityTable}
            fileName={t("charts.quality.file", { year })}
            labels={cardLabels}
            empty={qualityTotal > 0 ? null : t("charts.empty")}
          >
            <QualityMix parts={quality} locale={locale} unit={unit} />
          </ChartCard>
        </div>
      </div>

      <ChartCard
        title={t("charts.monthly.title")}
        description={t("charts.monthly.description")}
        methodology={t("charts.monthly.methodology")}
        table={monthTable}
        fileName={t("charts.monthly.file", { year })}
        labels={cardLabels}
        empty={anyMonth ? null : t("charts.empty")}
      >
        <StackedMonthly months={months} scopeLabels={scopeLabels} locale={locale} unit={unit} />
      </ChartCard>

      <ChartCard
        title={t("charts.top.title")}
        description={t("charts.top.description")}
        methodology={t("charts.top.methodology")}
        table={categoryTable}
        fileName={t("charts.top.file", { year })}
        labels={cardLabels}
        empty={bars.length > 0 ? null : t("charts.empty")}
      >
        <TopCategories bars={bars} scopeLabels={scopeLabels} locale={locale} unit={unit} />
      </ChartCard>
    </section>
  );
}
