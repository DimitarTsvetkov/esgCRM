import { formatDate, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, PageHeader, StatusBadge } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { FormMessage, inputClass } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { getStaffRole, getUser } from "@/lib/session";
import { listOrganizations } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { canStaff } from "@esg/auth";

export default async function StaffHome({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const user = (await getUser())!;
  const role = await getStaffRole(user.id);
  const t = await getTranslations("staff");
  const search = (query.q ?? "").trim().slice(0, 200) || null;
  const rows = canStaff(role, "orgs.view")
    ? await listOrganizations(await createClient(), search)
    : null;

  return (
    <>
      <PageHeader title={t("companies.title")} description={t("companies.description")} />
      {query.error === "not_allowed" ? (
        <FormMessage tone="error">{t("errors.not_allowed")}</FormMessage>
      ) : null}
      {rows === null ? (
        <Card>
          <CardBody className="text-sm">{t("companies.steward")}</CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <form method="get" className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
                {t("companies.search")}
                <input
                  name="q"
                  defaultValue={search ?? ""}
                  className={inputClass}
                  placeholder={t("companies.searchHint")}
                />
              </label>
              <Button type="submit" variant="secondary">
                {t("companies.find")}
              </Button>
            </form>
            {rows.length === 0 ? (
              <p className="text-sm text-secondary">{t("companies.none")}</p>
            ) : (
              <div className="relative overflow-x-auto" tabIndex={0}>
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <caption className="sr-only">{t("companies.title")}</caption>
                  <thead className="text-secondary">
                    <tr className="border-b border-border">
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {t("companies.name")}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {t("companies.eik")}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {t("companies.members")}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {t("companies.plan")}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {t("companies.lastImport")}
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        {t("companies.created")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-border last:border-0">
                        <td className="py-2 pr-4">
                          <Link
                            href={`/staff/orgs/${r.id}`}
                            className="font-medium text-brand-700 underline underline-offset-4"
                          >
                            {r.legal_name}
                          </Link>
                          {r.suspended_at ? (
                            <>
                              {" "}
                              <StatusBadge status="critical">{t("org.suspendedBadge")}</StatusBadge>
                            </>
                          ) : null}
                        </td>
                        <td className="py-2 pr-4 font-mono">{r.eik ?? "—"}</td>
                        <td className="py-2 pr-4">{r.members}</td>
                        <td className="py-2 pr-4">
                          {r.plan ? `${r.plan} · ${r.status ?? ""}` : "—"}
                        </td>
                        <td className="py-2 pr-4">
                          {r.last_import_at ? formatDate(r.last_import_at, locale) : "—"}
                        </td>
                        <td className="py-2">{formatDate(r.created_at, locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </>
  );
}
