import { canStaff, isPlatformRole } from "@esg/auth";
import { formatDateTime, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getStaffRole, getUser } from "@/lib/session";
import { loadStaffLog } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";

export default async function StaffLogPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = (await getUser())!;
  if (!canStaff(await getStaffRole(user.id), "log.view")) notFound();
  const t = await getTranslations("staff");
  const tRoles = await getTranslations("staff.roles");
  const entries = await loadStaffLog(await createClient());
  const describe = (action: string, d: Record<string, unknown>) => {
    const key = action.replace(".", "_");
    const role = (v: unknown) => (isPlatformRole(v) ? tRoles(v) : "—");
    const values = {
      person: String(d.person ?? "—"),
      to: role(d.to),
      reason: String(d.reason ?? ""),
      minutes: String(d.minutes ?? ""),
    };
    return t.has(`log.actions.${key}`) ? t(`log.actions.${key}` as "log.title", values) : action;
  };
  return (
    <>
      <PageHeader title={t("log.title")} description={t("log.description")} />
      <Card>
        <CardBody>
          {entries.length === 0 ? (
            <p className="text-sm text-secondary">{t("log.none")}</p>
          ) : (
            <div className="relative overflow-x-auto" tabIndex={0}>
              <table className="w-full min-w-[40rem] text-left text-sm">
                <caption className="sr-only">{t("log.title")}</caption>
                <thead className="text-secondary">
                  <tr className="border-b border-border">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      {t("log.when")}
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      {t("log.who")}
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      {t("log.what")}
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      {t("log.company")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id} className="border-b border-border align-top last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {formatDateTime(e.created_at, locale)}
                      </td>
                      <td className="py-2 pr-4">{e.actor ?? t("log.system")}</td>
                      <td className="py-2 pr-4 break-words">{describe(e.action, e.details)}</td>
                      <td className="py-2">
                        {e.organization_id && e.organization ? (
                          <Link
                            href={`/staff/orgs/${e.organization_id}`}
                            className="text-brand-700 underline underline-offset-4"
                          >
                            {e.organization}
                          </Link>
                        ) : (
                          "—"
                        )}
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
