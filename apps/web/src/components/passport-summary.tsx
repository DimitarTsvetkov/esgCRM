import { formatDate, formatEmissions, type Locale } from "@esg/i18n";
import { StatusBadge, type Status } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** The public fields of a passport, as verify_report() and open_share_link() return them. */
export interface PublicPassport {
  /** Absent on share links, which only ever open passports. */
  kind?: "esg_passport" | "vsme_basic";
  status: "issued" | "superseded" | "revoked" | "expired";
  verify_code: string;
  version: number;
  legal_name: string;
  eik: string | null;
  period_from: string;
  period_to: string;
  /** Null for a VSME report issued without a footprint calculation. */
  totals: { totalKg: string; scope1Kg: string; scope2LocationKg: string; scope3Kg: string } | null;
  /** The score band, only when it is not preliminary (verify page only). */
  score?: { band: string; total: number } | null;
  intensity: { perEmployeeKg: string | null } | null;
  issued_at: string;
  valid_until: string;
  snapshot_hash: string;
  newer_code: string | null;
}

const TONE: Record<PublicPassport["status"], Status> = {
  issued: "good",
  superseded: "warning",
  revoked: "critical",
  expired: "warning",
};

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

/**
 * Status, company, period and totals of a passport: shared by the public check page and the
 * page behind a share link. Only fields the report rules allow, never the snapshot itself.
 */
export async function PassportSummary({
  report,
  locale,
}: {
  report: PublicPassport;
  locale: Locale;
}) {
  const t = await getTranslations("verify");
  const tStatus = await getTranslations("passport.status");
  const tScopes = await getTranslations("passport.scopes");
  const year = report.period_from.slice(0, 4);
  const period =
    report.period_from.endsWith("-01-01") && report.period_to === `${year}-12-31`
      ? year
      : `${formatDate(report.period_from, locale)} – ${formatDate(report.period_to, locale)}`;
  const totals = report.totals;
  const total = Number(totals?.totalKg ?? 0);
  const em = (kg: string) =>
    formatEmissions(kg, locale, total < 10_000 ? { unit: "kg", maximumFractionDigits: 0 } : {});
  const rows: Array<[string, string]> = [
    ...(report.kind
      ? ([
          [
            t("kind.label"),
            report.kind === "vsme_basic" ? t("kind.vsme_basic") : t("kind.esg_passport"),
          ],
        ] as Array<[string, string]>)
      : []),
    [t("company"), report.legal_name],
    ...(report.eik ? ([[t("eik"), report.eik]] as Array<[string, string]>) : []),
    [t("period"), period],
    [t("version"), String(report.version)],
    [t("issued"), formatDate(report.issued_at, locale)],
    [t("validUntil"), formatDate(report.valid_until, locale)],
    ...(report.score
      ? ([
          [t("score"), t("scoreValue", { band: report.score.band, total: report.score.total })],
        ] as Array<[string, string]>)
      : []),
  ];
  const figures: Array<[string, string]> = totals
    ? [
        [t("total"), em(totals.totalKg)],
        [tScopes("scope1"), em(totals.scope1Kg)],
        [tScopes("scope2"), em(totals.scope2LocationKg)],
        [tScopes("scope3"), em(totals.scope3Kg)],
        ...(report.intensity?.perEmployeeKg
          ? ([[t("perEmployee"), em(report.intensity.perEmployeeKg)]] as Array<[string, string]>)
          : []),
      ]
    : [];
  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="sr-only">{t("statusLabel")}: </span>
          <StatusBadge status={TONE[report.status]}>{tStatus(report.status)}</StatusBadge>
          <span className="font-mono text-xs text-secondary">{report.verify_code}</span>
        </div>
        <p className="text-sm text-primary">{t(`statusText.${report.status}`)}</p>
        {report.newer_code ? (
          <Link href={`/v/${report.newer_code}`} className={linkClass}>
            {t("newer")}
          </Link>
        ) : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-secondary">{k}</dt>
            <dd className="font-medium break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">{t("totals")}</h2>
        {figures.length === 0 ? <p className="text-sm text-secondary">{t("noFigures")}</p> : null}
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
          {figures.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-secondary">{k}</dt>
              <dd className="text-right font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-secondary">{t("hash")}</p>
        <p className="font-mono text-xs break-all">{report.snapshot_hash}</p>
        <p className="text-xs text-secondary">{t("hashHint")}</p>
      </div>
      <p className="text-xs text-secondary">{t("selfDeclared")}</p>
    </>
  );
}
