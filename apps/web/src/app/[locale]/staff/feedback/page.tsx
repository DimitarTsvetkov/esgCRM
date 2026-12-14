import { canStaff } from "@esg/auth";
import { formatDateTime, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { getStaffRole, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { setFeedbackHandledAction } from "../actions";

const DONE = ["handled", "reopened"] as const;
const ERRORS = ["not_allowed", "not_found", "failed"] as const;

interface FeedbackRow {
  id: string;
  created_at: string;
  kind: "problem" | "idea" | "question" | "praise";
  message: string;
  page: string | null;
  rating: number | null;
  handled_at: string | null;
  person: string | null;
  email: string | null;
  organization_id: string | null;
  organization: string | null;
}

/** What pilot companies write to us (step 2.11). */
export default async function StaffFeedbackPage({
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
  if (!canStaff(role, "feedback.view")) notFound();
  const handle = canStaff(role, "feedback.handle");
  const all = query.view === "all";
  const t = await getTranslations("staff.feedback");
  const tKinds = await getTranslations("feedback.kinds");
  const { data } = await (await createClient()).rpc("staff_feedback", { only_open: !all });
  const rows = (data ?? []) as FeedbackRow[];
  const done = DONE.find((d) => d === query.done);
  const error = ERRORS.find((e) => e === query.error);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        action={
          <Link
            href={all ? "/staff/feedback" : "/staff/feedback?view=all"}
            className="text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            {all ? t("showOpen") : t("showAll")}
          </Link>
        }
      />
      {done ? <FormMessage tone="info">{t(`done.${done}`)}</FormMessage> : null}
      {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}
      <Card>
        <CardBody>
          {rows.length === 0 ? (
            <p className="text-sm text-secondary">{all ? t("noneAll") : t("noneOpen")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="staff-feedback">
              {rows.map((f) => (
                <li key={f.id} className="flex flex-wrap items-start gap-4 py-4">
                  <div className="flex min-w-64 flex-1 flex-col gap-1">
                    <p className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                      <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 font-medium text-primary">
                        {tKinds(f.kind)}
                      </span>
                      <span>{formatDateTime(f.created_at, locale)}</span>
                      {f.rating ? <span>{t("rating", { value: f.rating })}</span> : null}
                      {f.handled_at ? (
                        <span>
                          {t("handledAt", { time: formatDateTime(f.handled_at, locale) })}
                        </span>
                      ) : null}
                    </p>
                    <p className="whitespace-pre-line">{f.message}</p>
                    <p className="text-sm text-secondary">
                      {t("from", {
                        person: f.person ?? "—",
                        email: f.email ?? "—",
                        organization: f.organization ?? "—",
                      })}
                      {f.page ? ` · ${f.page}` : ""}
                    </p>
                    {f.organization_id ? (
                      <Link
                        href={`/staff/orgs/${f.organization_id}`}
                        className="self-start text-sm text-brand-700 underline underline-offset-4"
                      >
                        {t("openCompany")}
                      </Link>
                    ) : null}
                  </div>
                  {handle ? (
                    <form action={setFeedbackHandledAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="feedbackId" value={f.id} />
                      <input type="hidden" name="handled" value={f.handled_at ? "0" : "1"} />
                      <SubmitButton variant="secondary" size="sm">
                        {f.handled_at ? t("reopen") : t("markHandled")}
                      </SubmitButton>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  );
}
