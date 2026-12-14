import { can } from "@esg/auth";
import { ACTION_LIBRARY, Decimal, suggestActions } from "@esg/calc";
import { formatDate, formatPercent, type Locale } from "@esg/i18n";
import { Alert, Badge, Card, CardBody, PageHeader, StatusBadge, type Status } from "@esg/ui";
import { ChartCard, emissionsText, TargetPathway, type EmissionUnit } from "@esg/ui/charts";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { loadPlan, type PlanAction } from "@/lib/plan";
import {
  pathwayRows,
  targetStatus,
  TARGET_SCOPES,
  type PlanStatus,
  type Target,
  type YearTotals,
} from "@/lib/plan-core";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { archiveTarget, deleteAction } from "./actions";
import { ActionForm, AddLibraryButton, TargetForm } from "./forms";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

const STATUS_BADGE: Record<PlanStatus, Status> = {
  planned: "neutral",
  in_progress: "warning",
  done: "good",
  dropped: "neutral",
};

export default async function PlanPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const t = await getTranslations("plan");
  const tCharts = await getTranslations("dashboard.charts");
  const supabase = await createClient();
  const plan = await loadPlan(supabase, active.organizationId);
  const manage = can(active.role, "plan.manage");
  const editable = canEdit(active, "action_plan");

  const biggest = Math.max(
    0,
    ...plan.totals.map((x) => Number(x.scope1) + Number(x.scope2Location) + Number(x.scope3)),
  );
  const unit: EmissionUnit = biggest < 10_000 ? "kg" : "t";
  const em = (kg: number | string) => emissionsText(Number(kg), locale, unit);
  const years = plan.totals.map((x) => x.year).sort((a, b) => b - a);
  const freeScopes = TARGET_SCOPES.filter((s) => !plan.targets.some((x) => x.scope === s));
  const members = plan.members.map((m) => ({ value: m.id, label: m.name ?? t("actions.noName") }));
  const memberName = new Map(members.map((m) => [m.value, m.label]));
  const inPlan = new Set(plan.actions.map((a) => a.libraryKey).filter((k): k is string => !!k));
  const suggestions = suggestActions(plan.categoryKg, inPlan);
  const libraryTitle = (a: PlanAction) =>
    a.libraryKey && ACTION_LIBRARY.some((x) => x.key === a.libraryKey)
      ? t(`library.${a.libraryKey}.title` as never)
      : a.title;
  const planned = plan.actions
    .filter((a) => a.status !== "dropped" && a.estKg)
    .reduce((sum, a) => sum.plus(a.estKg!), new Decimal(0));
  const cardLabels = {
    showTable: tCharts("showTable"),
    showChart: tCharts("showChart"),
    download: tCharts("download"),
    methodology: tCharts("methodology"),
    table: tCharts("table"),
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />

      {plan.totals.length === 0 ? (
        <Alert tone="info">
          {t("noFootprint")}{" "}
          <Link href="/footprint" className={linkClass}>
            {t("noFootprintLink")}
          </Link>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4" aria-labelledby="targets-title">
        <h2 id="targets-title" className="text-lg font-semibold">
          {t("target.title")}
        </h2>
        {plan.targets.length === 0 ? (
          <p className="text-sm text-secondary">{t("target.none")}</p>
        ) : null}
        {plan.targets.map((target) => (
          <TargetCard
            key={target.id}
            target={target}
            totals={plan.totals}
            locale={locale}
            unit={unit}
            em={em}
            labels={cardLabels}
            manage={manage}
            t={t}
          />
        ))}
        {manage && freeScopes.length > 0 && years.length > 0 ? (
          <Card>
            <CardBody className="flex flex-col gap-4">
              <h3 className="text-base font-semibold">{t("target.new")}</h3>
              <TargetForm scopes={freeScopes} years={years} />
            </CardBody>
          </Card>
        ) : null}
        {!manage && plan.targets.length === 0 ? (
          <p className="text-sm text-secondary">{t("target.askAdmin")}</p>
        ) : null}
      </section>

      <Card>
        <CardBody className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("suggestions.title")}</h2>
          <p className="text-sm text-secondary">
            {plan.latest
              ? t("suggestions.basis", { year: plan.latest.year })
              : t("suggestions.noBasis")}
          </p>
          {suggestions.length === 0 ? (
            <p className="text-sm text-secondary">{t("suggestions.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="plan-suggestions">
              {suggestions.map(({ action, estimateKg }) => (
                <li key={action.key} className="flex flex-wrap items-start gap-3 py-3">
                  <div className="flex min-w-56 flex-1 flex-col gap-1">
                    <p className="font-medium">{t(`library.${action.key}.title` as never)}</p>
                    <p className="text-sm text-secondary">
                      {t(`library.${action.key}.description` as never)}
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge>{t("actions.scopeN", { scope: action.scope })}</Badge>
                      <Badge>{t(`actions.costs.${action.costBand}`)}</Badge>
                      {action.marketBasedOnly ? <Badge>{t("suggestions.marketOnly")}</Badge> : null}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className="text-sm tabular-nums">
                      {estimateKg
                        ? t("suggestions.estimate", { value: em(estimateKg.toNumber()) })
                        : t("suggestions.noEstimate")}
                    </span>
                    {editable ? (
                      <AddLibraryButton actionKey={action.key} label={t("suggestions.add")} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-secondary">{t("suggestions.disclaimer")}</p>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{t("actions.title")}</h2>
            {planned.gt(0) ? (
              <span className="text-sm text-secondary" data-testid="plan-total">
                {t("actions.total", { value: em(planned.toNumber()) })}
              </span>
            ) : null}
          </div>
          {plan.actions.length === 0 ? (
            <p className="text-sm text-secondary">{t("actions.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="plan-actions">
              {plan.actions.map((a) => (
                <li key={a.id} className="py-3">
                  <details className="group">
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="min-w-48 flex-1 font-medium">{libraryTitle(a)}</span>
                      <StatusBadge status={STATUS_BADGE[a.status]}>
                        {t(`actions.statuses.${a.status}`)}
                      </StatusBadge>
                      <span className="text-sm text-secondary">
                        {[
                          a.ownerUserId ? memberName.get(a.ownerUserId) : null,
                          a.dueDate
                            ? t("actions.due", { date: formatDate(a.dueDate, locale) })
                            : null,
                          a.estKg ? t("suggestions.estimate", { value: em(a.estKg) }) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </summary>
                    <div className="mt-3 flex flex-col gap-3 rounded-md border border-border p-4">
                      {a.description ? <p className="text-sm">{a.description}</p> : null}
                      {a.libraryKey && !a.description ? (
                        <p className="text-sm text-secondary">
                          {t(`library.${a.libraryKey}.description` as never)}
                        </p>
                      ) : null}
                      {editable ? (
                        <ActionForm
                          members={members}
                          {...(a.libraryKey ? { libraryTitle: a.title } : {})}
                          values={{
                            id: a.id,
                            libraryKey: a.libraryKey,
                            title: a.title,
                            description: a.description,
                            scope: a.scope,
                            estKg: a.estKg,
                            costBand: a.costBand,
                            ownerUserId: a.ownerUserId,
                            dueDate: a.dueDate,
                            status: a.status,
                          }}
                        />
                      ) : (
                        <p className="text-sm text-secondary">{t("actions.readOnly")}</p>
                      )}
                      {manage ? (
                        <form action={deleteAction} className="self-start">
                          <input type="hidden" name="locale" value={locale} />
                          <input type="hidden" name="id" value={a.id} />
                          <button
                            type="submit"
                            className="text-sm font-medium text-danger-600 underline underline-offset-4"
                          >
                            {t("actions.delete")}
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
          {editable ? (
            <details className="rounded-md border border-border p-4">
              <summary className="cursor-pointer font-medium">{t("actions.custom")}</summary>
              <div className="mt-4">
                <ActionForm members={members} />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      <p className="text-sm text-secondary">{t("disclaimer")}</p>
    </>
  );
}

function TargetCard({
  target,
  totals,
  locale,
  unit,
  em,
  labels,
  manage,
  t,
}: {
  target: Target;
  totals: YearTotals[];
  locale: Locale;
  unit: EmissionUnit;
  em: (kg: number | string) => string;
  labels: {
    showTable: string;
    showChart: string;
    download: string;
    methodology: string;
    table: string;
  };
  manage: boolean;
  t: Awaited<ReturnType<typeof getTranslations<"plan">>>;
}) {
  const rows = pathwayRows(target, totals);
  const status = targetStatus(target, totals);
  const pct = formatPercent(Number(target.reductionPct) / 100, locale);
  const scopeName = t(`target.scopes.${target.scope}`);
  const headline = t("target.headline", {
    pct,
    scope: scopeName,
    year: target.targetYear,
    base: target.baseYear,
  });
  const table = {
    columns: [t("target.year"), t("target.actual"), t("target.line")],
    rows: rows.map((r) => [
      String(r.year),
      r.actual === null ? "—" : em(r.actual),
      r.target === null ? "—" : em(r.target),
    ]),
  };
  return (
    <div className="flex flex-col gap-2" data-testid="plan-target">
      <ChartCard
        title={headline}
        description={t("target.description", {
          base: em(target.baseKg),
          target: em(status.targetKg),
        })}
        methodology={t("target.methodology")}
        table={table}
        fileName={`target-${target.scope}-${target.targetYear}`}
        labels={labels}
      >
        <TargetPathway
          points={rows}
          locale={locale}
          unit={unit}
          labels={{ actual: t("target.actual"), target: t("target.line") }}
        />
      </ChartCard>
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-sm">
          {status.year === null || status.actualKg === null || status.allowedKg === null
            ? t("target.noProgress")
            : t(status.onTrack ? "target.onTrack" : "target.offTrack", {
                year: status.year,
                actual: em(status.actualKg),
                allowed: em(status.allowedKg),
              })}
        </p>
        {target.note ? <p className="text-sm text-secondary">{target.note}</p> : null}
        {manage ? (
          <form action={archiveTarget}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={target.id} />
            <button
              type="submit"
              className="text-sm font-medium text-danger-600 underline underline-offset-4"
            >
              {t("target.archive")}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
