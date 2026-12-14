import { getCategory } from "@esg/factors/taxonomy";
import { formatPercent, type Locale } from "@esg/i18n";
import { Badge, Card, CardBody, cn, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { Amount, BookingDate, tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { aiCategorizer } from "@/lib/categorize";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { acceptSuggestions, runCategorization } from "./actions";
import { CategoryForm } from "./category-form";

const TABS = ["needs_review", "auto", "confirmed", "excluded"] as const;
type Tab = (typeof TABS)[number];
const PAGE_SIZE = 50;

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const tab: Tab = TABS.includes(query.tab as Tab) ? (query.tab as Tab) : "needs_review";
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const editable = canEdit(active, "categories");
  const t = await getTranslations("review");
  const tTable = await getTranslations("imports.table");
  const supabase = await createClient();
  const org = active.organizationId;

  const count = (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) =>
    build(base()).then((r) => r.count ?? 0);
  function base() {
    return supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org);
  }
  const filter = (q: ReturnType<typeof base>, which: Tab) =>
    which === "excluded"
      ? q.eq("excluded", true)
      : q.eq("excluded", false).eq("categorization_status", which);
  const [pending, ...tabCounts] = await Promise.all([
    count((q) => q.eq("categorization_status", "pending")),
    ...TABS.map((which) => count((q) => filter(q, which))),
  ]);

  let rowsQuery = supabase
    .from("transactions")
    .select(
      "id, booked_at, amount, currency, direction, description, counterparty_name, counterparty_norm, category_code, category_source, category_confidence, categorization_status",
    )
    .eq("organization_id", org);
  rowsQuery =
    tab === "excluded"
      ? rowsQuery.eq("excluded", true)
      : rowsQuery.eq("excluded", false).eq("categorization_status", tab);
  const { data: rows } = await rowsQuery
    .order("booked_at", { ascending: false })
    .order("id")
    .limit(PAGE_SIZE);
  const ids = (rows ?? []).map((r) => r.id as string);
  const { data: reasons } = ids.length
    ? await supabase
        .from("categorizations")
        .select("transaction_id, reason")
        .in("transaction_id", ids)
        .eq("is_current", true)
    : { data: [] };
  const reasonOf = new Map(
    (reasons ?? []).map((r) => [r.transaction_id as string, r.reason as string | null]),
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {query.saved ? (
        <FormMessage tone="info">
          {query.rule !== undefined
            ? t("savedRule", { count: Number(query.rule) || 0 })
            : t("saved")}
        </FormMessage>
      ) : null}
      {query.accepted ? (
        <FormMessage tone="info">
          {t("accepted", { count: Number(query.accepted) || 0 })}
        </FormMessage>
      ) : null}
      {query.ran ? (
        <FormMessage tone={query.aiFailed ? "error" : "info"}>
          {query.aiFailed
            ? t("aiFailed")
            : t("ran", { decided: Number(query.decided) || 0, review: Number(query.review) || 0 })}
        </FormMessage>
      ) : null}
      {!editable ? <FormMessage tone="info">{t("readOnly")}</FormMessage> : null}
      {aiCategorizer() === null ? <p className="text-sm text-secondary">{t("noAi")}</p> : null}
      {pending > 0 ? (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <p>{t("pending", { count: pending })}</p>
            {editable ? (
              <form action={runCategorization}>
                <input type="hidden" name="locale" value={locale} />
                <SubmitButton size="sm">{t("runNow")}</SubmitButton>
              </form>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      <nav aria-label={t("title")} className="flex flex-wrap gap-2">
        {TABS.map((which, i) => (
          <Link
            key={which}
            href={`/review?tab=${which}`}
            aria-current={which === tab ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium",
              which === tab
                ? "border-brand-600 bg-brand-50 text-brand-700"
                : "border-border-strong text-primary hover:bg-surface-2",
            )}
          >
            {t("tabCount", { label: t(`tabs.${which}`), count: tabCounts[i] ?? 0 })}
          </Link>
        ))}
      </nav>

      <Card>
        <CardBody className="flex flex-col gap-3">
          {tab === "excluded" ? (
            <p className="text-sm text-secondary">{t("excludedHint")}</p>
          ) : null}
          {!rows || rows.length === 0 ? (
            <p className="text-sm text-secondary">{t(`empty.${tab}`)}</p>
          ) : (
            <>
              {tab === "needs_review" && editable ? (
                <form action={acceptSuggestions} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="locale" value={locale} />
                  {ids.map((id) => (
                    <input key={id} type="hidden" name="ids" value={id} />
                  ))}
                  <SubmitButton size="sm" variant="secondary">
                    {t("acceptAll")}
                  </SubmitButton>
                  <span className="text-xs text-secondary">{t("acceptAllHint")}</span>
                </form>
              ) : null}
              <div className="overflow-x-auto" tabIndex={0}>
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
                        {tTable("counterparty")} / {tTable("description")}
                      </th>
                      <th scope="col" className={thClass}>
                        {t("category")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const code = r.category_code as string | null;
                      const cat = getCategory(code);
                      const source = r.category_source as
                        "rule_org" | "rule_global" | "ai" | "user" | null;
                      const confidence =
                        r.category_confidence === null ? null : Number(r.category_confidence);
                      const reason = reasonOf.get(r.id as string);
                      // No rule matched and Claude gave no answer (or is switched off).
                      const noAnswer =
                        source === "ai" && (!code || code === "unknown") && !confidence;
                      const label = `${t("category")}: ${(r.counterparty_name as string | null) ?? (r.description as string | null) ?? ""}`;
                      return (
                        <tr key={r.id as string}>
                          <td className={tdClass}>
                            <BookingDate value={r.booked_at as string} locale={locale} />
                          </td>
                          <td className={`${tdClass} text-right`}>
                            <Amount
                              value={String(r.amount)}
                              currency={r.currency as string}
                              direction={r.direction as "in" | "out"}
                              locale={locale}
                            />
                          </td>
                          <td className={tdClass}>
                            <div className="font-medium">
                              {(r.counterparty_name as string | null) ?? "—"}
                            </div>
                            <div className="text-secondary">
                              {(r.description as string | null) ?? ""}
                            </div>
                          </td>
                          <td className={tdClass}>
                            <div className="mb-2 flex flex-wrap gap-1.5">
                              <Badge>
                                {!code || code === "unknown"
                                  ? t("groups.unknown")
                                  : cat?.scope
                                    ? t("scope", { scope: cat.scope })
                                    : t("notCounted")}
                              </Badge>
                              {source && !noAnswer ? <Badge>{t(`source.${source}`)}</Badge> : null}
                              {confidence !== null && source !== "user" && !noAnswer ? (
                                <Badge>
                                  {t("confidence", {
                                    percent: formatPercent(confidence, locale, {
                                      maximumFractionDigits: 0,
                                    }),
                                  })}
                                </Badge>
                              ) : null}
                            </div>
                            {reason && source === "ai" ? (
                              <p className="mb-2 text-xs text-secondary">
                                {t("reason")}: {reason}
                              </p>
                            ) : null}
                            {editable ? (
                              <CategoryForm
                                id={r.id as string}
                                current={code}
                                counterparty={
                                  (r.counterparty_norm as string | null)
                                    ? ((r.counterparty_name as string | null) ?? null)
                                    : null
                                }
                                label={label}
                                tab={tab}
                              />
                            ) : (
                              <span>{cat ? (locale === "bg" ? cat.nameBg : cat.nameEn) : "—"}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}
