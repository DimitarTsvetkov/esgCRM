import { formatDateTime, type Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { FormMessage } from "@/components/form";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { FeedbackForm } from "./form";

/** Feedback for the pilot: problems, ideas, questions. Our team answers from the staff console. */
export default async function FeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ done?: string; from?: string }>;
}) {
  const locale = (await params).locale as Locale;
  const { done, from } = await searchParams;
  const user = (await getUser())!;
  const t = await getTranslations("feedback");
  const supabase = await createClient();
  const { data } = await supabase
    .from("feedback")
    .select("id, kind, message, created_at, handled_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);
  const mine = data ?? [];
  const page = typeof from === "string" && from.startsWith("/") ? from.slice(0, 300) : "";

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardBody className="flex flex-col gap-4">
            {done === "sent" ? <FormMessage tone="info">{t("thanks")}</FormMessage> : null}
            <FeedbackForm page={page} />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 className="font-semibold">{t("mine")}</h2>
            {mine.length === 0 ? (
              <p className="text-sm text-secondary">{t("none")}</p>
            ) : (
              <ul
                className="flex flex-col divide-y divide-border text-sm"
                data-testid="my-feedback"
              >
                {mine.map((f) => (
                  <li key={f.id as string} className="flex flex-col gap-1 py-2">
                    <span className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                      <span>{t(`kinds.${f.kind as "idea"}`)}</span>
                      <span>{formatDateTime(f.created_at as string, locale)}</span>
                      <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-primary">
                        {f.handled_at ? t("status.handled") : t("status.open")}
                      </span>
                    </span>
                    <span className="line-clamp-3">{f.message as string}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
