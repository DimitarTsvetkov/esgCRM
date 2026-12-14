import type { Locale } from "@esg/i18n";
import { formatMoney } from "@esg/i18n";
import { categoryName } from "@esg/factors/taxonomy";
import { Card, CardBody, EmptyState, PageHeader } from "@esg/ui";
import { ArrowLeftRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Amount, BookingDate, tableClass, tdClass, thClass } from "@/components/amount";
import { Link } from "@/i18n/navigation";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;

export default async function TransactionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const locale = (await params).locale as Locale;
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? "1", 10) || 1);
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const t = await getTranslations("transactions");
  const tTable = await getTranslations("imports.table");
  const supabase = await createClient();
  const from = (page - 1) * PAGE_SIZE;
  const { data: rows, count } = await supabase
    .from("transactions")
    .select(
      "id, booked_at, amount, currency, amount_eur, direction, counterparty_name, description, category_code",
      { count: "exact" },
    )
    .eq("organization_id", active.organizationId)
    .order("booked_at", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (total === 0) {
    return (
      <>
        <PageHeader title={t("title")} description={t("description")} />
        <EmptyState
          icon={ArrowLeftRight}
          title={t("empty")}
          action={
            <Link
              href="/imports"
              className="text-sm font-medium text-brand-700 underline underline-offset-4"
            >
              {t("upload")}
            </Link>
          }
        />
      </>
    );
  }

  const pageLink = (p: number, label: string, rel: "prev" | "next") => (
    <Link
      href={`/transactions?page=${p}`}
      rel={rel}
      className="rounded-[var(--radius-input)] border border-border-strong px-3 py-1.5 text-sm font-medium hover:bg-surface-2"
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <Card>
        <CardBody className="flex flex-col gap-3">
          <p className="text-sm text-secondary">{t("count", { count: total })}</p>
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
                  <th scope="col" className={`${thClass} text-right`}>
                    {tTable("amountEur")}
                  </th>
                  <th scope="col" className={thClass}>
                    {tTable("counterparty")}
                  </th>
                  <th scope="col" className={thClass}>
                    {t("category")}
                  </th>
                  <th scope="col" className={thClass}>
                    {tTable("description")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((tx) => (
                  <tr key={tx.id as string}>
                    <td className={tdClass}>
                      <BookingDate value={tx.booked_at as string} locale={locale} />
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <Amount
                        value={String(tx.amount)}
                        currency={tx.currency as string}
                        direction={tx.direction as "in" | "out"}
                        locale={locale}
                      />
                    </td>
                    <td className={`${tdClass} text-right tabular-nums whitespace-nowrap`}>
                      {tx.amount_eur === null ? (
                        <span className="text-secondary">{t("noEur")}</span>
                      ) : (
                        formatMoney(String(tx.amount_eur), locale)
                      )}
                    </td>
                    <td className={tdClass}>{(tx.counterparty_name as string | null) ?? "—"}</td>
                    <td className={tdClass}>
                      {categoryName(tx.category_code as string | null, locale)}
                    </td>
                    <td className={tdClass}>{(tx.description as string | null) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <nav
              className="flex items-center justify-between gap-3"
              aria-label={t("pageOf", { page, pages })}
            >
              {page > 1 ? pageLink(page - 1, t("previous"), "prev") : <span />}
              <span className="text-sm text-secondary">{t("pageOf", { page, pages })}</span>
              {page < pages ? pageLink(page + 1, t("next"), "next") : <span />}
            </nav>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
