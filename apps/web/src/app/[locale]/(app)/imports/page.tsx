import { formatDate, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Uploader } from "./uploader";

export default async function ImportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ deleted?: string }>;
}) {
  const locale = (await params).locale as Locale;
  const { deleted } = await searchParams;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const t = await getTranslations("imports");
  const supabase = await createClient();
  const { data: imports } = await supabase
    .from("imports")
    .select(
      "id, file_name, created_at, period_from, period_to, rows_imported, rows_duplicate, rows_error",
    )
    .eq("organization_id", active.organizationId)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {deleted ? <FormMessage tone="info">{t("summary.deleted")}</FormMessage> : null}
      {canEdit(active, "bank_files") ? (
        <Uploader />
      ) : (
        <FormMessage tone="info">{t("upload.readOnly")}</FormMessage>
      )}
      <Card>
        <CardBody className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("history.title")}</h2>
          {!imports || imports.length === 0 ? (
            <p className="text-sm text-secondary">{t("history.empty")}</p>
          ) : (
            <div className="overflow-x-auto" tabIndex={0}>
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>
                      {t("history.file")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("history.uploaded")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("history.period")}
                    </th>
                    <th scope="col" className={thClass}>
                      {t("history.result")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {imports.map((i) => (
                    <tr key={i.id as string}>
                      <td className={tdClass}>
                        <Link
                          href={`/imports/${i.id as string}`}
                          className="font-medium text-brand-700 underline-offset-4 hover:underline"
                        >
                          {i.file_name as string}
                        </Link>
                      </td>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        {formatDate(i.created_at as string, locale)}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        {i.period_from
                          ? `${formatDate(i.period_from as string, locale)} – ${formatDate(i.period_to as string, locale)}`
                          : "—"}
                      </td>
                      <td className={tdClass}>
                        {t("history.resultText", {
                          imported: i.rows_imported as number,
                          duplicates: i.rows_duplicate as number,
                          errors: i.rows_error as number,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </>
  );
}
