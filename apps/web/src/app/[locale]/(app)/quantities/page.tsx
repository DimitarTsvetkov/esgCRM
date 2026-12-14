import { ACTIVITY_TYPES, activityUnits, getActivityType } from "@esg/factors";
import { categoryName } from "@esg/factors/taxonomy";
import { formatNumber, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@esg/ui";
import { Gauge } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Amount, BookingDate, tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { deleteQuantity } from "./actions";
import { QuantityForm, type QuantityInitial, type TypeOption } from "./quantity-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUANTITY_CATEGORIES = [...new Set(ACTIVITY_TYPES.map((t) => t.categoryCode))];
const WAITING_LIMIT = 100;

function monthBounds(isoDate: string): [string, string] {
  const [y, m] = isoDate.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return [`${y}-${mm}-01`, `${y}-${mm}-${String(last).padStart(2, "0")}`];
}

export default async function QuantitiesPage({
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
  const editable = canEdit(active, "quantities");
  const t = await getTranslations("quantities");
  const tSetup = await getTranslations("setup.operations");
  const tTable = await getTranslations("imports.table");
  const supabase = await createClient();
  const org = active.organizationId;

  const thisYear = new Date().getFullYear();
  const requested = Number(query.year);
  const year =
    Number.isInteger(requested) && requested >= 2010 && requested <= thisYear
      ? requested
      : thisYear;
  const years = [thisYear, thisYear - 1, thisYear - 2];
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;

  const [{ data: sites }, { data: vehicles }, { data: records }] = await Promise.all([
    supabase.from("sites").select("id, name").eq("organization_id", org).order("created_at"),
    supabase
      .from("vehicles")
      .select("id, kind, fuel, count")
      .eq("organization_id", org)
      .order("created_at"),
    supabase
      .from("activity_records")
      .select(
        "id, activity_type, quantity, unit, period_from, period_to, site_id, vehicle_id, transaction_id, note",
      )
      .eq("organization_id", org)
      .gte("period_from", from)
      .lte("period_from", to)
      .order("period_from", { ascending: false })
      .limit(1000),
  ]);
  const siteOptions = (sites ?? []).map((s) => ({ id: s.id as string, name: s.name as string }));
  const vehicleOptions = (vehicles ?? []).map((v) => ({
    id: v.id as string,
    name: `${v.count} × ${tSetup(`vehicleKinds.${v.kind as "car"}`)} (${tSetup(`fuels.${v.fuel as "diesel"}`)})`,
  }));
  const nameOf = (list: { id: string; name: string }[], id: unknown) =>
    list.find((x) => x.id === id)?.name ?? null;

  // Fuel and energy payments of the year that have no quantity yet.
  const { data: candidates } = await supabase
    .from("transactions")
    .select(
      "id, booked_at, amount, currency, direction, description, counterparty_name, category_code",
    )
    .eq("organization_id", org)
    .eq("direction", "out")
    .eq("excluded", false)
    .in("category_code", QUANTITY_CATEGORIES)
    .gte("booked_at", from)
    .lte("booked_at", to)
    .order("booked_at", { ascending: false })
    .limit(500);
  const candidateIds = (candidates ?? []).map((c) => c.id as string);
  const { data: linked } = candidateIds.length
    ? await supabase
        .from("activity_records")
        .select("transaction_id")
        .eq("organization_id", org)
        .in("transaction_id", candidateIds)
    : { data: [] };
  const linkedIds = new Set((linked ?? []).map((l) => l.transaction_id as string));
  const waiting = (candidates ?? []).filter((c) => !linkedIds.has(c.id as string));

  // The form: correcting a record, adding one for a payment, or a blank one.
  const typeOptions: TypeOption[] = ACTIVITY_TYPES.map((x) => ({
    key: x.key,
    name: locale === "bg" ? x.nameBg : x.nameEn,
    group: x.group,
    units: activityUnits(x.key, year),
  }));
  let initial: QuantityInitial = {
    id: null,
    activityType: "fuel.diesel",
    quantity: "",
    unit: "l",
    periodFrom: from,
    periodTo: to,
    siteId: null,
    vehicleId: null,
    transactionId: null,
    note: null,
  };
  let payment: string | null = null;
  const editing =
    query.edit && UUID.test(query.edit)
      ? ((records ?? []).find((r) => r.id === query.edit) ??
        (
          await supabase
            .from("activity_records")
            .select(
              "id, activity_type, quantity, unit, period_from, period_to, site_id, vehicle_id, transaction_id, note",
            )
            .eq("organization_id", org)
            .eq("id", query.edit)
            .maybeSingle()
        ).data)
      : null;
  if (editing) {
    initial = {
      id: editing.id as string,
      activityType: editing.activity_type as string,
      quantity: String(Number(editing.quantity)),
      unit: editing.unit as string,
      periodFrom: editing.period_from as string,
      periodTo: editing.period_to as string,
      siteId: (editing.site_id as string | null) ?? null,
      vehicleId: (editing.vehicle_id as string | null) ?? null,
      transactionId: (editing.transaction_id as string | null) ?? null,
      note: (editing.note as string | null) ?? null,
    };
  } else if (query.transaction && UUID.test(query.transaction)) {
    const { data: tx } = await supabase
      .from("transactions")
      .select("id, booked_at, amount, currency, description, counterparty_name, category_code")
      .eq("organization_id", org)
      .eq("id", query.transaction)
      .maybeSingle();
    if (tx) {
      const type =
        ACTIVITY_TYPES.find((x) => x.categoryCode === tx.category_code) ?? ACTIVITY_TYPES[0]!;
      const [pFrom, pTo] = monthBounds(tx.booked_at as string);
      initial = {
        ...initial,
        activityType: type.key,
        unit: activityUnits(type.key, Number(pFrom.slice(0, 4)))[0] ?? "",
        periodFrom: pFrom,
        periodTo: pTo,
        transactionId: tx.id as string,
      };
      payment = [tx.counterparty_name, tx.description, `${tx.amount} ${tx.currency}`]
        .filter(Boolean)
        .join(" · ");
    }
  }
  const linkClass = "font-medium text-brand-700 underline underline-offset-4";

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {query.saved ? <FormMessage tone="info">{t("saved")}</FormMessage> : null}
      {query.deleted ? <FormMessage tone="info">{t("deleted")}</FormMessage> : null}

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

      {editable && waiting.length > 0 ? (
        <Card>
          <CardHeader
            title={t("waiting.title", { count: waiting.length })}
            description={t("waiting.hint")}
          />
          <CardBody>
            <div
              className="relative overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={t("waiting.title", { count: waiting.length })}
            >
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>
                      {tTable("date")}
                    </th>
                    <th scope="col" className={`${thClass} text-right`}>
                      {tTable("amount")}
                    </th>
                    <th scope="col" className={thClass}>
                      {tTable("counterparty")}
                    </th>
                    <th scope="col" className={thClass}>
                      <span className="sr-only">{t("waiting.action")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.slice(0, WAITING_LIMIT).map((c) => (
                    <tr key={c.id as string}>
                      <td className={tdClass}>
                        <BookingDate value={c.booked_at as string} locale={locale} />
                      </td>
                      <td className={`${tdClass} text-right`}>
                        <Amount
                          value={String(c.amount)}
                          currency={c.currency as string}
                          direction="out"
                          locale={locale}
                        />
                      </td>
                      <td className={tdClass}>
                        <div className="font-medium">
                          {(c.counterparty_name as string | null) ?? "—"}
                        </div>
                        <div className="text-secondary">
                          {categoryName(c.category_code as string, locale)}
                          {c.description ? ` · ${c.description as string}` : ""}
                        </div>
                      </td>
                      <td className={tdClass}>
                        <Link
                          href={`/quantities?year=${year}&transaction=${c.id as string}#quantity-form`}
                          className={linkClass}
                        >
                          {t("waiting.add")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {editable ? (
        <Card id="quantity-form">
          <CardHeader
            title={initial.id ? t("form.editTitle") : t("form.title")}
            description={t("form.hint")}
          />
          <CardBody>
            <QuantityForm
              key={`${initial.id ?? ""}|${initial.transactionId ?? ""}|${year}`}
              types={typeOptions}
              sites={siteOptions}
              vehicles={vehicleOptions}
              initial={initial}
              payment={payment}
            />
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={t("list.title", { year })} />
        <CardBody>
          {(records ?? []).length === 0 ? (
            <EmptyState icon={Gauge} title={t("list.empty")} />
          ) : (
            <div
              className="relative overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={t("list.title", { year })}
            >
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>
                      {t("list.period")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("form.type")}
                    </th>
                    <th scope="col" className={`${thClass} text-right`}>
                      {t("form.quantity")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("list.where")}
                    </th>
                    {editable ? (
                      <th scope="col" className={thClass}>
                        <span className="sr-only">{t("list.actions")}</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {(records ?? []).map((r) => {
                    const type = getActivityType(r.activity_type as string);
                    const where = [
                      nameOf(siteOptions, r.site_id),
                      nameOf(vehicleOptions, r.vehicle_id),
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <tr key={r.id as string}>
                        <td className={tdClass}>
                          <BookingDate value={r.period_from as string} locale={locale} /> –{" "}
                          <BookingDate value={r.period_to as string} locale={locale} />
                        </td>
                        <td className={tdClass}>
                          <div className="font-medium">
                            {type
                              ? locale === "bg"
                                ? type.nameBg
                                : type.nameEn
                              : (r.activity_type as string)}
                          </div>
                          {r.transaction_id ? (
                            <div className="text-xs text-secondary">{t("list.fromPayment")}</div>
                          ) : null}
                          {r.note ? (
                            <div className="text-xs text-secondary">{r.note as string}</div>
                          ) : null}
                        </td>
                        <td className={`${tdClass} text-right tabular-nums`}>
                          {formatNumber(String(r.quantity), locale, { maximumFractionDigits: 3 })}{" "}
                          {t(`units.${r.unit as "l"}`)}
                        </td>
                        <td className={tdClass}>{where || "—"}</td>
                        {editable ? (
                          <td className={tdClass}>
                            <div className="flex items-center gap-3">
                              <Link
                                href={`/quantities?year=${year}&edit=${r.id as string}#quantity-form`}
                                className={linkClass}
                              >
                                {t("list.edit")}
                              </Link>
                              <form action={deleteQuantity}>
                                <input type="hidden" name="locale" value={locale} />
                                <input type="hidden" name="id" value={r.id as string} />
                                <input type="hidden" name="year" value={year} />
                                <SubmitButton size="sm" variant="secondary">
                                  {t("list.delete")}
                                </SubmitButton>
                              </form>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      <p className="text-xs text-secondary">{t("footnote")}</p>
    </>
  );
}
