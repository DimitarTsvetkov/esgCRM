import { formatDateTime, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, CardHeader, StatusBadge, type Status } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import {
  decideApprovalAction,
  requestApprovalAction,
  withdrawApprovalAction,
} from "@/app/[locale]/(app)/reports/approval-actions";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import type { LatestApproval } from "@/lib/approvals";
import type { ApprovalState, ApprovalView } from "@/lib/approvals-core";

const TONE: Record<ApprovalState, Status> = {
  none: "neutral",
  pending: "warning",
  approved: "good",
  rejected: "critical",
  changed: "warning",
};
const OUTCOMES = ["requested", "approved", "rejected", "withdrawn"] as const;
const ERRORS = ["own", "closed", "reason", "notAllowed", "notReady", "failed"] as const;
const textareaClass =
  "min-h-20 w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 py-2 text-sm text-primary";

/** Sign-off before issuing (step 2.9): shown on the reports pages when the company requires it. */
export async function ApprovalCard({
  kind,
  year,
  locale,
  view,
  latest,
  query,
}: {
  kind: "esg_passport" | "vsme_basic";
  year: number;
  locale: Locale;
  view: ApprovalView;
  latest: LatestApproval | null;
  query: Record<string, string | undefined>;
}) {
  const t = await getTranslations("approvals");
  const outcome = OUTCOMES.find((o) => o === query.approval);
  const error = ERRORS.find((e) => e === query.approvalError);
  const row = latest?.row;
  const someone = t("someone");
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="year" value={year} />
    </>
  );

  return (
    <Card id="approval">
      <CardHeader title={t("title", { year })} />
      <CardBody className="flex flex-col gap-4">
        <p className="text-sm text-secondary">{t("intro")}</p>
        {outcome ? <FormMessage tone="info">{t(`outcome.${outcome}`)}</FormMessage> : null}
        {error ? <FormMessage tone="error">{t(`errors.${error}`)}</FormMessage> : null}

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={TONE[view.state]}>{t(`state.${view.state}`)}</StatusBadge>
          <span className="text-sm text-primary">{t(`explain.${view.state}`)}</span>
        </div>

        {row && view.state !== "none" ? (
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-secondary">{t("requestedBy")}</dt>
            <dd>
              {t("byOn", {
                name: latest?.requesterName ?? someone,
                date: formatDateTime(row.requestedAt, locale),
              })}
            </dd>
            {row.note ? (
              <>
                <dt className="text-secondary">{t("requestNote")}</dt>
                <dd className="break-words whitespace-pre-line">{row.note}</dd>
              </>
            ) : null}
            {row.decidedAt ? (
              <>
                <dt className="text-secondary">{t("decidedBy")}</dt>
                <dd>
                  {t("byOn", {
                    name: latest?.deciderName ?? someone,
                    date: formatDateTime(row.decidedAt, locale),
                  })}
                </dd>
              </>
            ) : null}
            {row.decisionNote ? (
              <>
                <dt className="text-secondary">{t("decisionNote")}</dt>
                <dd className="break-words whitespace-pre-line">{row.decisionNote}</dd>
              </>
            ) : null}
          </dl>
        ) : null}

        {view.canDecide && row ? (
          <form action={decideApprovalAction} className="flex flex-col gap-3">
            {hidden}
            <input type="hidden" name="approvalId" value={row.id} />
            <Field label={t("decide.note")} hint={t("decide.hint")}>
              <textarea name="note" maxLength={1000} className={textareaClass} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <SubmitButton name="decision" value="approve">
                {t("decide.approve")}
              </SubmitButton>
              <SubmitButton name="decision" value="reject" variant="secondary">
                {t("decide.reject")}
              </SubmitButton>
            </div>
          </form>
        ) : view.ownRequest ? (
          <p className="text-sm text-secondary">{t("waitingOthers")}</p>
        ) : null}

        {view.canRequest ? (
          <form action={requestApprovalAction} className="flex flex-col gap-3">
            {hidden}
            <Field label={t("request.note")} hint={t("request.hint")}>
              <textarea name="note" maxLength={1000} className={textareaClass} />
            </Field>
            <div>
              <SubmitButton>
                {view.state === "none" ? t("request.action") : t("request.again")}
              </SubmitButton>
            </div>
          </form>
        ) : null}

        {view.canWithdraw && row ? (
          <form action={withdrawApprovalAction}>
            {hidden}
            <input type="hidden" name="approvalId" value={row.id} />
            <Button type="submit" variant="ghost" size="sm">
              {t("withdraw")}
            </Button>
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}
