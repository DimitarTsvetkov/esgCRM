import { canStaff } from "@esg/auth";
import { formatDate, formatDateTime, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, PageHeader, StatusBadge, type Status } from "@esg/ui";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { getStaffRole, getUser } from "@/lib/session";
import { accessState, loadOverview } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import {
  addNoteAction,
  approveBreakGlassAction,
  endAccessAction,
  openCompanyAction,
  requestAccessAction,
  requestBreakGlassAction,
  setSuspensionAction,
} from "../../actions";

const DONE = [
  "note",
  "suspended",
  "restored",
  "requested",
  "breakGlassRequested",
  "breakGlassApproved",
  "ended",
] as const;
const ERRORS = [
  "not_allowed",
  "reason_required",
  "access_open",
  "access_closed",
  "approval_own_request",
  "not_found",
  "failed",
] as const;
const TONE: Record<string, Status> = {
  requested: "warning",
  active: "good",
  declined: "neutral",
  ended: "neutral",
};
const textareaClass =
  "min-h-20 w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 py-2 text-sm text-primary";
const th = "py-2 pr-4 font-medium";

export default async function StaffOrgPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { locale: l, id } = await params;
  const locale = l as Locale;
  const query = await searchParams;
  const user = (await getUser())!;
  const role = await getStaffRole(user.id);
  if (!canStaff(role, "orgs.view") || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const view = await loadOverview(await createClient(), id);
  if (!view) notFound();
  const t = await getTranslations("staff");
  const tRoles = await getTranslations("roles");
  const done = DONE.find((d) => d === query.done);
  const error = ERRORS.find((e) => e === query.error);
  const now = new Date();
  const access = view.access.map((a) => ({ ...a, state: accessState(a, now) }));
  const mine = access.find((a) => a.staffUserId === user.id && a.state === "active");
  const myOpenRequest = access.find(
    (a) => a.staffUserId === user.id && a.kind === "consent" && a.state === "requested",
  );
  const glassToApprove = access.filter(
    (a) => a.kind === "break_glass" && a.state === "requested" && a.staffUserId !== user.id,
  );
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={view.org.id} />
    </>
  );
  const roleName = (r: string) => (tRoles.has(r) ? tRoles(r as "owner") : r);

  return (
    <>
      <div>
        <Link href="/staff" className="text-sm text-brand-700 underline underline-offset-4">
          {t("org.back")}
        </Link>
      </div>
      <PageHeader
        title={view.org.legalName}
        description={t("org.facts", {
          eik: view.org.eik ?? "—",
          type: view.org.type,
          date: formatDate(view.org.createdAt, locale),
        })}
      />
      {done ? <FormMessage tone="info">{t(`done.${done}`)}</FormMessage> : null}
      {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}
      {view.org.suspendedAt ? (
        <FormMessage tone="error">
          {t("org.suspendedOn", {
            date: formatDateTime(view.org.suspendedAt, locale),
            reason: view.org.suspendedReason ?? "",
          })}
        </FormMessage>
      ) : null}

      <Card id="access">
        <CardHeader title={t("access.title")} />
        <CardBody className="flex flex-col gap-4 text-sm">
          <p className="text-secondary">{t("access.intro")}</p>
          {mine ? (
            <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-input)] border border-brand-600/40 bg-brand-50 px-4 py-3">
              <span className="font-medium">
                {t("access.youHave", { time: formatDateTime(mine.expiresAt!, locale) })}
              </span>
              <form action={openCompanyAction}>
                {hidden}
                <SubmitButton size="sm">{t("access.open")}</SubmitButton>
              </form>
              <form action={endAccessAction}>
                {hidden}
                <input type="hidden" name="accessId" value={mine.id} />
                <Button type="submit" variant="ghost" size="sm">
                  {t("access.end")}
                </Button>
              </form>
            </div>
          ) : null}
          {canStaff(role, "access.request") && !mine && !myOpenRequest ? (
            <form action={requestAccessAction} className="flex flex-col gap-3">
              {hidden}
              <Field label={t("access.reason")} hint={t("access.reasonHint")}>
                <textarea
                  name="reason"
                  required
                  minLength={10}
                  maxLength={1000}
                  className={textareaClass}
                />
              </Field>
              <div>
                <SubmitButton>{t("access.request")}</SubmitButton>
              </div>
            </form>
          ) : myOpenRequest ? (
            <p>{t("access.waiting")}</p>
          ) : null}
          {glassToApprove.length > 0 && canStaff(role, "breakGlass.approve") ? (
            <ul className="flex flex-col gap-2">
              {glassToApprove.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center gap-3 rounded-[var(--radius-input)] border border-danger-600/40 bg-danger-50 px-4 py-3"
                >
                  <span>
                    {t("access.glassWaiting", { name: a.staff ?? "—", reason: a.reason })}
                  </span>
                  <form action={approveBreakGlassAction}>
                    {hidden}
                    <input type="hidden" name="accessId" value={a.id} />
                    <SubmitButton size="sm" variant="secondary">
                      {t("access.glassApprove")}
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
          {access.length > 0 ? (
            <div className="relative overflow-x-auto" tabIndex={0}>
              <table className="w-full min-w-[40rem] text-left">
                <caption className="sr-only">{t("access.history")}</caption>
                <thead className="text-secondary">
                  <tr className="border-b border-border">
                    <th scope="col" className={th}>
                      {t("access.when")}
                    </th>
                    <th scope="col" className={th}>
                      {t("access.who")}
                    </th>
                    <th scope="col" className={th}>
                      {t("access.kind")}
                    </th>
                    <th scope="col" className={th}>
                      {t("access.reason")}
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      {t("access.state")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {access.map((a) => (
                    <tr key={a.id} className="border-b border-border align-top last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {formatDateTime(a.requestedAt, locale)}
                      </td>
                      <td className="py-2 pr-4">{a.staff ?? "—"}</td>
                      <td className="py-2 pr-4">{t(`access.kinds.${a.kind}`)}</td>
                      <td className="py-2 pr-4 break-words">{a.reason}</td>
                      <td className="py-2">
                        <StatusBadge status={TONE[a.state] ?? "neutral"}>
                          {t(`access.states.${a.state}`)}
                        </StatusBadge>
                        {a.state === "active" && a.expiresAt ? (
                          <span className="block text-xs text-secondary">
                            {t("access.until", { time: formatDateTime(a.expiresAt, locale) })}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {canStaff(role, "breakGlass.request") ? (
            <details className="rounded-[var(--radius-input)] border border-border px-4 py-3">
              <summary className="cursor-pointer font-medium">{t("access.glassTitle")}</summary>
              <form action={requestBreakGlassAction} className="mt-3 flex flex-col gap-3">
                {hidden}
                <p className="text-secondary">{t("access.glassIntro")}</p>
                <Field label={t("access.reason")} hint={t("access.reasonHint")}>
                  <textarea
                    name="reason"
                    required
                    minLength={10}
                    maxLength={1000}
                    className={textareaClass}
                  />
                </Field>
                <div>
                  <SubmitButton variant="secondary">{t("access.glassRequest")}</SubmitButton>
                </div>
              </form>
            </details>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("org.account")} />
        <CardBody className="flex flex-col gap-6 text-sm">
          <p>
            {view.subscription
              ? t("org.plan", {
                  plan: view.subscription.plan,
                  status: view.subscription.status,
                  date: view.subscription.trialEndsAt
                    ? formatDate(view.subscription.trialEndsAt, locale)
                    : view.subscription.currentPeriodEnd
                      ? formatDate(view.subscription.currentPeriodEnd, locale)
                      : "—",
                })
              : t("org.noPlan")}
          </p>
          <section aria-labelledby="members-h" className="flex flex-col gap-2">
            <h2 id="members-h" className="font-semibold">
              {t("org.members")}
            </h2>
            <div className="relative overflow-x-auto" tabIndex={0}>
              <table className="w-full min-w-[36rem] text-left">
                <thead className="text-secondary">
                  <tr className="border-b border-border">
                    <th scope="col" className={th}>
                      {t("org.name")}
                    </th>
                    <th scope="col" className={th}>
                      {t("org.email")}
                    </th>
                    <th scope="col" className={th}>
                      {t("org.role")}
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      {t("org.since")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.members.map((m) => (
                    <tr key={m.userId} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4">{m.name ?? "—"}</td>
                      <td className="py-2 pr-4 break-all">{m.email}</td>
                      <td className="py-2 pr-4">
                        {roleName(m.role)}
                        {m.status !== "active" ? ` (${m.status})` : ""}
                      </td>
                      <td className="py-2">{formatDate(m.since, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section aria-labelledby="inv-h" className="flex flex-col gap-2">
            <h2 id="inv-h" className="font-semibold">
              {t("org.invitations")}
            </h2>
            {view.invitations.length === 0 ? (
              <p className="text-secondary">{t("org.none")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {view.invitations.map((i) => (
                  <li key={i.email}>
                    {t("org.invitation", {
                      email: i.email,
                      role: roleName(i.role),
                      date: formatDate(i.expiresAt, locale),
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="imp-h" className="flex flex-col gap-2">
            <h2 id="imp-h" className="font-semibold">
              {t("org.imports")}
            </h2>
            {view.imports.length === 0 ? (
              <p className="text-secondary">{t("org.none")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {view.imports.map((i) => (
                  <li key={`${i.fileName}-${i.createdAt}`} className="break-words">
                    {t("org.import", {
                      file: i.fileName,
                      status: i.status,
                      imported: i.rowsImported,
                      total: i.rowsTotal,
                      errors: i.rowsError,
                      date: formatDateTime(i.createdAt, locale),
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("notes.title")} />
        <CardBody className="flex flex-col gap-4 text-sm">
          <p className="text-secondary">{t("notes.intro")}</p>
          {canStaff(role, "orgs.note") ? (
            <form action={addNoteAction} className="flex flex-col gap-3">
              {hidden}
              <Field label={t("notes.new")}>
                <textarea name="body" required maxLength={4000} className={textareaClass} />
              </Field>
              <div>
                <SubmitButton variant="secondary">{t("notes.add")}</SubmitButton>
              </div>
            </form>
          ) : null}
          {view.notes.length === 0 ? (
            <p className="text-secondary">{t("notes.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {view.notes.map((n) => (
                <li key={n.createdAt} className="py-2">
                  <p className="break-words whitespace-pre-line">{n.body}</p>
                  <p className="text-xs text-secondary">
                    {n.author ?? "—"}, {formatDateTime(n.createdAt, locale)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {canStaff(role, "orgs.suspend") ? (
        <Card>
          <CardHeader title={t("suspend.title")} />
          <CardBody className="flex flex-col gap-3 text-sm">
            <p className="text-secondary">{t("suspend.intro")}</p>
            {view.org.suspendedAt ? (
              <form action={setSuspensionAction}>
                {hidden}
                <input type="hidden" name="suspend" value="0" />
                <SubmitButton variant="secondary">{t("suspend.restore")}</SubmitButton>
              </form>
            ) : (
              <form action={setSuspensionAction} className="flex flex-col gap-3">
                {hidden}
                <input type="hidden" name="suspend" value="1" />
                <Field label={t("suspend.reason")} hint={t("access.reasonHint")}>
                  <textarea
                    name="reason"
                    required
                    minLength={10}
                    maxLength={1000}
                    className={textareaClass}
                  />
                </Field>
                <div>
                  <SubmitButton variant="secondary">{t("suspend.action")}</SubmitButton>
                </div>
              </form>
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
