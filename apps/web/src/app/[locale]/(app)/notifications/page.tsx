import { formatDateTime, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { SubmitButton } from "@/components/form";
import { loadEmailMode, loadNotifications } from "@/lib/notifications";
import { notificationView } from "@/lib/notifications-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { markAllRead, markRead, openNotification } from "./actions";
import { EmailSettingsForm } from "./settings-form";

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = (await params).locale as Locale;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const t = await getTranslations("notifications");
  const supabase = await createClient();
  const [items, mode] = await Promise.all([
    loadNotifications(supabase, active.organizationId),
    loadEmailMode(supabase, active.organizationId, user.id),
  ]);
  const unread = items.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        action={
          unread > 0 ? (
            <form action={markAllRead}>
              <input type="hidden" name="locale" value={locale} />
              <SubmitButton variant="secondary">{t("markAllRead")}</SubmitButton>
            </form>
          ) : null
        }
      />
      <Card>
        <CardBody className="flex flex-col gap-2">
          <p className="text-sm text-secondary" data-testid="unread">
            {t("unread", { count: unread })}
          </p>
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-secondary">{t("none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="notifications">
              {items.map((n) => {
                const view = notificationView(n, locale);
                return (
                  <li key={n.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="flex min-w-56 flex-1 flex-col gap-0.5">
                      <p className={n.readAt ? "font-medium" : "font-semibold"}>
                        {n.readAt ? null : (
                          <span className="mr-2 inline-block rounded-sm bg-brand-600 px-1.5 py-0.5 align-middle text-xs font-medium text-on-brand">
                            {t("new")}
                          </span>
                        )}{" "}
                        {view.title}
                      </p>
                      <p className="text-sm text-secondary">{view.body}</p>
                      <p className="text-xs text-secondary">
                        {formatDateTime(n.createdAt, locale)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <form action={openNotification}>
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="id" value={n.id} />
                        <SubmitButton variant="secondary" size="sm">
                          {t("open")}
                        </SubmitButton>
                      </form>
                      {n.readAt ? null : (
                        <form action={markRead}>
                          <input type="hidden" name="locale" value={locale} />
                          <input type="hidden" name="id" value={n.id} />
                          <SubmitButton variant="ghost" size="sm">
                            {t("markRead")}
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
      <section id="settings" aria-labelledby="settings-title" className="scroll-mt-20">
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 id="settings-title" className="text-lg font-semibold">
              {t("settings.title")}
            </h2>
            <EmailSettingsForm mode={mode} organization={active.organizationName} />
          </CardBody>
        </Card>
      </section>
    </>
  );
}
