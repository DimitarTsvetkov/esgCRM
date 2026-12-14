import { canStaff, isPlatformRole, PLATFORM_ROLES } from "@esg/auth";
import { formatDate, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, PageHeader } from "@esg/ui";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { getStaffRole, getUser } from "@/lib/session";
import { listStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { removeStaffAction, setStaffRoleAction } from "../actions";

const DONE = ["saved", "removed"] as const;
const ERRORS = ["not_allowed", "user_not_found", "last_platform_owner", "failed"] as const;

export default async function StaffTeamPage({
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
  if (!canStaff(role, "staff.view")) notFound();
  const manage = canStaff(role, "staff.manage");
  const t = await getTranslations("staff");
  const tRoles = await getTranslations("staff.roles");
  const staff = await listStaff(await createClient());
  const done = DONE.find((d) => d === query.done);
  const error = ERRORS.find((e) => e === query.error);

  return (
    <>
      <PageHeader title={t("team.title")} description={t("team.description")} />
      {done ? <FormMessage tone="info">{t(`done.${done}`)}</FormMessage> : null}
      {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}
      <Card>
        <CardHeader title={t("team.list")} />
        <ul className="divide-y divide-border">
          {staff.map((s) => (
            <li
              key={s.user_id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3 text-sm"
            >
              <span className="min-w-40 flex-1">
                <span className="font-medium">{s.name ?? s.email}</span>
                <span className="block text-secondary break-all">{s.email}</span>
              </span>
              <span>{isPlatformRole(s.role) ? tRoles(s.role) : s.role}</span>
              <span className="text-secondary">{formatDate(s.granted_at, locale)}</span>
              {manage && s.user_id !== user.id ? (
                <form action={removeStaffAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="userId" value={s.user_id} />
                  <Button type="submit" variant="ghost" size="sm">
                    {t("team.remove")}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      {manage ? (
        <Card>
          <CardHeader title={t("team.add")} />
          <CardBody className="flex flex-col gap-4">
            <p className="text-sm text-secondary">{t("team.addIntro")}</p>
            <form action={setStaffRoleAction} className="flex flex-wrap items-end gap-4">
              <input type="hidden" name="locale" value={locale} />
              <div className="min-w-64 flex-1">
                <Field label={t("team.email")}>
                  <input name="email" type="email" required className={inputClass} />
                </Field>
              </div>
              <Field label={t("team.role")}>
                <select name="role" defaultValue="support_agent" className={inputClass}>
                  {PLATFORM_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {tRoles(r)}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton>{t("team.save")}</SubmitButton>
            </form>
            <ul className="text-sm text-secondary">
              {PLATFORM_ROLES.map((r) => (
                <li key={r}>
                  <strong>{tRoles(r)}:</strong> {t(`roleHelp.${r}`)}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
