import { getCategory } from "@esg/factors/taxonomy";
import { formatDate, formatEmissions, formatMoney, formatNumber, type Locale } from "@esg/i18n";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@esg/ui";
import { Decimal } from "@esg/calc";
import { Calculator } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { calculateFootprint } from "./actions";

const PAGE = 1000;
const REASONS = [
  "needs_quantity",
  "uncategorised",
  "no_eur_amount",
  "unfactored",
  "unknown_category",
] as const;
type Reason = (typeof REASONS)[number];

interface LineRow {
  category_code: string | null;
  scope: number | null;
  method: string | null;
  scope2_method: string | null;
  spend_eur: string | null;
  kg_co2e: string | null;
  unfactored_reason: string | null;
}

export default async function FootprintPage({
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
  const editable = canEdit(active, "footprint");
  const t = await getTranslations("footprint");
  const supabase = await createClient();
  const org = active.organizationId;

  // Default year: the year of the latest payment, else the current one.
  const { data: latest } = await supabase
    .from("transactions")
    .select("booked_at")
    .eq("organization_id", org)
    .order("booked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const thisYear = new Date().getFullYear();
  const latestYear = latest ? Number(String(latest.booked_at).slice(0, 4)) : thisYear;
  const requested = Number(query.year);
  const year =
    Number.isInteger(requested) && requested >= 2010 && requested <= thisYear
      ? requested
      : latestYear;
  const years = Array.from(new Set([thisYear, thisYear - 1, thisYear - 2, latestYear, year]))
    .filter((y) => y >= 2010)
    .sort((a, b) => b - a);

  const { data: run } = await supabase
    .from("calculation_runs")
    .select(
      "id, created_at, scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg, line_count, unfactored_count",
    )
    .eq("organization_id", org)
    .eq("period_from", `${year}-01-01`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const lines: LineRow[] = [];
  if (run) {
    for (let from = 0; ; from += PAGE) {
      const { data } = await supabase
        .from("emission_lines")
        .select(
          "category_code, scope, method, scope2_method, spend_eur, kg_co2e, unfactored_reason",
        )
        .eq("run_id", run.id)
        .order("id")
        .range(from, from + PAGE - 1);
      lines.push(...((data ?? []) as LineRow[]));
      if (!data || data.length < PAGE) break;
    }
  }

  // Totals by category (counted lines) and by reason (lines left out).
  const byCategory = new Map<
    string,
    { scope: number; method: string; count: number; spend: Decimal; kg: Decimal }
  >();
  const byReason = new Map<Reason, { count: number; spend: Decimal }>();
  for (const l of lines) {
    if (l.unfactored_reason) {
      const reason = (REASONS as readonly string[]).includes(l.unfactored_reason)
        ? (l.unfactored_reason as Reason)
        : "unfactored";
      const r = byReason.get(reason) ?? { count: 0, spend: new Decimal(0) };
      r.count += 1;
      if (l.spend_eur) r.spend = r.spend.plus(l.spend_eur);
      byReason.set(reason, r);
      continue;
    }
    // Market-based Scope 2 is shown apart (in the note under the tiles), never summed in.
    if (l.scope2_method === "market") continue;
    const key = `${l.category_code}|${l.method}`;
    const c = byCategory.get(key) ?? {
      scope: l.scope ?? 0,
      method: l.method ?? "spend",
      count: 0,
      spend: new Decimal(0),
      kg: new Decimal(0),
    };
    c.count += 1;
    if (l.spend_eur) c.spend = c.spend.plus(l.spend_eur);
    c.kg = c.kg.plus(l.kg_co2e ?? 0);
    byCategory.set(key, c);
  }
  const categories = [...byCategory.entries()].sort(([, a], [, b]) => b.kg.comparedTo(a.kg));

  const tiles = run
    ? ([
        ["scope1", run.scope1_kg],
        ["scope2", run.scope2_location_kg],
        ["scope3", run.scope3_kg],
        ["total", run.total_kg],
      ] as const)
    : [];

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {query.done ? <FormMessage tone="info">{t("done")}</FormMessage> : null}
      {query.error ? (
        <FormMessage tone="error">
          {t(
            `errors.${query.error === "too_many" ? "tooMany" : query.error === "plan_required" ? "planRequired" : "failed"}`,
          )}
        </FormMessage>
      ) : null}

      <Card>
        <CardBody className="flex flex-wrap items-end justify-between gap-4">
          <form method="get" className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("year")}
              <select
                name="year"
                defaultValue={String(year)}
                className="h-10 rounded-md border border-border bg-surface-1 px-3"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="secondary">
              {t("show")}
            </Button>
          </form>
          {editable ? (
            <form action={calculateFootprint} className="flex flex-col items-end gap-1">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="year" value={year} />
              <SubmitButton>
                {run ? t("recalculate", { year }) : t("calculate", { year })}
              </SubmitButton>
              {run ? (
                <p className="text-xs text-secondary">
                  {t("calculatedOn", {
                    date: formatDate(run.created_at as string, locale, "long"),
                  })}
                </p>
              ) : null}
            </form>
          ) : null}
        </CardBody>
      </Card>

      {!run ? (
        <EmptyState
          icon={Calculator}
          title={t("empty.title", { year })}
          description={t(`empty.${editable ? "description" : "readOnly"}`)}
        />
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("totals")}>
            {tiles.map(([key, value]) => (
              <li key={key}>
                <Card className="h-full">
                  <CardBody className="flex flex-col gap-1">
                    <span className="text-sm text-secondary">{t(`tiles.${key}`)}</span>
                    <span className="text-2xl font-semibold tabular-nums">
                      {formatEmissions(String(value), locale)}
                    </span>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-sm text-secondary">
            {t("marketBased", { value: formatEmissions(String(run.scope2_market_kg), locale) })}
          </p>

          <Card>
            <CardHeader title={t("byCategory")} description={t("byCategoryHint")} />
            <CardBody>
              {categories.length === 0 ? (
                <p className="text-sm text-secondary">{t("noLines")}</p>
              ) : (
                <div
                  className="overflow-x-auto"
                  tabIndex={0}
                  role="region"
                  aria-label={t("byCategory")}
                >
                  <table className={tableClass}>
                    <thead>
                      <tr>
                        <th scope="col" className={thClass}>
                          {t("columns.category")}
                        </th>
                        <th scope="col" className={thClass}>
                          {t("columns.method")}
                        </th>
                        <th scope="col" className={`${thClass} text-right`}>
                          {t("columns.payments")}
                        </th>
                        <th scope="col" className={`${thClass} text-right`}>
                          {t("columns.spend")}
                        </th>
                        <th scope="col" className={`${thClass} text-right`}>
                          {t("columns.emissions")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map(([key, c]) => {
                        const cat = getCategory(key.split("|")[0]);
                        return (
                          <tr key={key}>
                            <td className={tdClass}>
                              <div className="font-medium">
                                {cat ? (locale === "bg" ? cat.nameBg : cat.nameEn) : "—"}
                              </div>
                              <div className="text-xs text-secondary">
                                {t("scope", { scope: c.scope })}
                              </div>
                            </td>
                            <td className={tdClass}>
                              <Badge>
                                {t(`methods.${c.method === "spend" ? "spend" : "activity"}`)}
                              </Badge>
                            </td>
                            <td className={`${tdClass} text-right tabular-nums`}>
                              {formatNumber(c.count, locale)}
                            </td>
                            <td className={`${tdClass} text-right tabular-nums`}>
                              {c.spend.isZero() ? "—" : formatMoney(c.spend.toString(), locale)}
                            </td>
                            <td className={`${tdClass} text-right tabular-nums`}>
                              {formatEmissions(c.kg.toString(), locale, {
                                unit: "kg",
                                maximumFractionDigits: 0,
                              })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {byReason.size > 0 ? (
            <Card>
              <CardHeader title={t("notCounted.title")} description={t("notCounted.hint")} />
              <CardBody>
                <ul className="flex flex-col gap-3">
                  {REASONS.filter((r) => byReason.has(r)).map((reason) => {
                    const r = byReason.get(reason)!;
                    return (
                      <li key={reason} className="flex flex-col gap-0.5">
                        <span className="font-medium">
                          {t(`notCounted.reasons.${reason}`, {
                            count: r.count,
                            amount: formatMoney(r.spend.toString(), locale),
                          })}
                        </span>
                        <span className="text-sm text-secondary">
                          {t(`notCounted.next.${reason}`)}{" "}
                          {reason === "needs_quantity" ? (
                            <Link
                              href={`/quantities?year=${year}`}
                              className="font-medium text-brand-700 underline underline-offset-4"
                            >
                              {t("notCounted.quantitiesLink")}
                            </Link>
                          ) : null}
                          {reason === "uncategorised" ? (
                            <Link
                              href="/review"
                              className="font-medium text-brand-700 underline underline-offset-4"
                            >
                              {t("notCounted.reviewLink")}
                            </Link>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardBody>
            </Card>
          ) : null}

          <p className="text-xs text-secondary">{t("sources")}</p>
        </>
      )}
    </>
  );
}
