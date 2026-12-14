import { can } from "@esg/auth";
import { formatDate, type Locale } from "@esg/i18n";
import type { RowError } from "@esg/ingest";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Amount, BookingDate, tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { deleteImport } from "../actions";

const ERRORS_SHOWN = 50;
const TRANSACTIONS_SHOWN = 100;

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[var(--radius-input)] border border-border p-4">
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      {hint ? <dd className="mt-1 text-xs text-secondary">{hint}</dd> : null}
    </div>
  );
}

export default async function ImportPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale: rawLocale, id } = await params;
  const locale = rawLocale as Locale;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const t = await getTranslations("imports");
  const supabase = await createClient();
  const { data: imp } = await supabase
    .from("imports")
    .select(
      "id, file_name, created_at, period_from, period_to, rows_total, rows_imported, rows_duplicate, rows_error, error_report",
    )
    .eq("id", id)
    .eq("organization_id", active.organizationId)
    .maybeSingle();
  if (!imp) notFound();
  const [{ data: transactions }, { count: fxPending }] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, booked_at, amount, currency, direction, counterparty_name, description")
      .eq("import_id", id)
      .order("booked_at", { ascending: true })
      .limit(TRANSACTIONS_SHOWN),
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("import_id", id)
      .is("amount_eur", null),
  ]);
  const errors = (imp.error_report ?? []) as RowError[];
  const n = (v: unknown) => String(v ?? 0);

  return (
    <>
      <PageHeader
        title={t("summary.title", { file: imp.file_name as string })}
        description={t("summary.uploadedBy", {
          date: formatDate(imp.created_at as string, locale),
        })}
      />
      <Link href="/imports" className="text-sm font-medium text-brand-700 hover:underline">
        {t("summary.back")}
      </Link>
      <Card>
        <CardBody className="flex flex-col gap-4">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={t("summary.total")} value={n(imp.rows_total)} />
            <Stat label={t("summary.imported")} value={n(imp.rows_imported)} />
            <Stat
              label={t("summary.duplicates")}
              value={n(imp.rows_duplicate)}
              hint={t("summary.duplicatesHint")}
            />
            <Stat label={t("summary.errors")} value={n(imp.rows_error)} />
          </dl>
          {imp.period_from ? (
            <p className="text-sm">
              {t("summary.period")}: {formatDate(imp.period_from as string, locale)} –{" "}
              {formatDate(imp.period_to as string, locale)}
            </p>
          ) : (
            <FormMessage tone="error">{t("summary.noValid")}</FormMessage>
          )}
          {fxPending ? (
            <FormMessage tone="info">{t("summary.fxPending", { count: fxPending })}</FormMessage>
          ) : null}
        </CardBody>
      </Card>

      {errors.length > 0 ? (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">{t("summary.errorsTitle")}</h2>
                <p className="text-sm text-secondary">{t("summary.errorsHint")}</p>
              </div>
              <a
                href={`/api/imports/${id}/errors?locale=${locale}`}
                download
                className="text-sm font-medium text-brand-700 underline underline-offset-4"
              >
                {t("summary.downloadErrors")}
              </a>
            </div>
            {errors.length > ERRORS_SHOWN ? (
              <p className="text-sm">
                {t("summary.errorsMore", { shown: ERRORS_SHOWN, total: errors.length })}
              </p>
            ) : null}
            <div className="overflow-x-auto" tabIndex={0}>
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>
                      {t("table.row")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("table.problem")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("table.content")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {errors.slice(0, ERRORS_SHOWN).map((e) => (
                    <tr key={`${e.row}-${e.reason}`}>
                      <td className={`${tdClass} tabular-nums`}>{e.row}</td>
                      <td className={tdClass}>{t(`rowErrors.${e.reason}`)}</td>
                      <td className={`${tdClass} font-mono text-xs break-all`}>{e.raw}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {transactions && transactions.length > 0 ? (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{t("summary.transactionsTitle")}</h2>
              <div className="flex flex-wrap gap-4">
                <Link
                  href="/review"
                  className="text-sm font-medium text-brand-700 underline underline-offset-4"
                >
                  {t("summary.reviewLink")}
                </Link>
                <Link
                  href="/transactions"
                  className="text-sm font-medium text-brand-700 underline underline-offset-4"
                >
                  {t("summary.allTransactions")}
                </Link>
              </div>
            </div>
            <div className="overflow-x-auto" tabIndex={0}>
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>
                      {t("table.date")}
                    </th>
                    <th scope="col" className={`${thClass} text-right`}>
                      {t("table.amount")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("table.counterparty")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("table.description")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => (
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
                      <td className={tdClass}>{(tx.counterparty_name as string | null) ?? "—"}</td>
                      <td className={tdClass}>{(tx.description as string | null) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {can(active.role, "data.delete") ? (
        <Card>
          <CardBody>
            <details>
              <summary className="cursor-pointer text-sm font-medium text-danger-600">
                {t("summary.delete")}
              </summary>
              <form action={deleteImport} className="mt-3 flex flex-col items-start gap-3">
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="locale" value={locale} />
                <p className="text-sm text-secondary">{t("summary.deleteHint")}</p>
                <SubmitButton variant="danger">{t("summary.deleteConfirm")}</SubmitButton>
              </form>
            </details>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
