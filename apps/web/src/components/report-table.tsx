import { formatDate, type Locale } from "@esg/i18n";
import { StatusBadge, type Status } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { tableClass, tdClass, thClass } from "@/components/amount";
import { Field, inputClass, SubmitButton } from "@/components/form";
import { displayStatus, type ReportRow } from "@/lib/passport";
import { revokeReportAction } from "@/app/[locale]/(app)/reports/actions";

const STATUS_TONE: Record<string, Status> = {
  issued: "good",
  superseded: "neutral",
  revoked: "critical",
  expired: "warning",
};
const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

/** Issued reports of one kind: status, downloads, public check page and revoking. */
export async function ReportTable({
  reports,
  locale,
  mayRevoke,
  back,
  empty,
  xlsx = false,
}: {
  reports: ReportRow[];
  locale: Locale;
  mayRevoke: boolean;
  /** Page to return to after revoking. */
  back: "/reports" | "/reports/vsme";
  empty: string;
  /** Also offer the Excel export (VSME report). */
  xlsx?: boolean;
}) {
  const t = await getTranslations("reports");
  const tStatus = await getTranslations("passport.status");
  return (
    <>
      {reports.length === 0 ? (
        <p className="text-sm text-secondary">{empty}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>{t("list.period")}</th>
                <th className={thClass}>{t("list.version")}</th>
                <th className={thClass}>{t("list.status")}</th>
                <th className={thClass}>{t("list.issued")}</th>
                <th className={thClass}>{t("list.validUntil")}</th>
                <th className={thClass}>{t("list.code")}</th>
                <th className={thClass}>{t("list.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => {
                const status = displayStatus(r);
                const revocable = mayRevoke && (r.status === "issued" || r.status === "superseded");
                return (
                  <tr key={r.id}>
                    <td className={tdClass}>{r.period_from.slice(0, 4)}</td>
                    <td className={`${tdClass} tabular-nums`}>{r.version}</td>
                    <td className={tdClass}>
                      <StatusBadge status={STATUS_TONE[status] ?? "neutral"}>
                        {tStatus(status)}
                      </StatusBadge>
                      {r.revoke_reason ? (
                        <p className="mt-1 max-w-56 text-xs text-secondary">
                          {t("list.revokedBecause", { reason: r.revoke_reason })}
                        </p>
                      ) : null}
                    </td>
                    <td className={tdClass}>{formatDate(r.issued_at, locale)}</td>
                    <td className={tdClass}>{formatDate(r.valid_until, locale)}</td>
                    <td className={`${tdClass} font-mono text-xs whitespace-nowrap`}>
                      {r.verify_code}
                    </td>
                    <td className={tdClass}>
                      <div className="flex flex-col items-start gap-1.5">
                        {(["bg", "en"] as const).map((l) => (
                          <a
                            key={l}
                            href={`/api/reports/${r.id}/pdf?locale=${l}`}
                            className={linkClass}
                            download
                          >
                            {t("list.download", { language: t(`languages.${l}`) })}
                          </a>
                        ))}
                        {xlsx
                          ? (["bg", "en"] as const).map((l) => (
                              <a
                                key={`x-${l}`}
                                href={`/api/reports/${r.id}/xlsx?locale=${l}`}
                                className={linkClass}
                                download
                              >
                                {t("list.downloadXlsx", { language: t(`languages.${l}`) })}
                              </a>
                            ))
                          : null}
                        <a
                          href={`/${locale}/v/${r.verify_code}`}
                          className={linkClass}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t("list.verifyPage")}
                        </a>
                        {revocable ? (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-sm font-medium text-danger-600">
                              {t("list.revoke")}
                            </summary>
                            <form
                              action={revokeReportAction}
                              className="mt-2 flex w-64 flex-col gap-2"
                            >
                              <input type="hidden" name="locale" value={locale} />
                              <input type="hidden" name="reportId" value={r.id} />
                              <input type="hidden" name="back" value={back} />
                              <Field label={t("list.revokeReason")} hint={t("list.revokeHint")}>
                                <input
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={500}
                                  className={inputClass}
                                />
                              </Field>
                              <SubmitButton variant="danger" size="sm">
                                {t("list.revokeConfirm")}
                              </SubmitButton>
                            </form>
                          </details>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
