import { can } from "@esg/auth";
import { LIMITS, monthlyCents, PRICES, type AccessState, type PaidPlan } from "@esg/billing";
import { isStripeConfigured } from "@esg/billing/stripe";
import { formatDate, formatMoney, type Locale } from "@esg/i18n";
import { Card, CardBody, CardHeader, PageHeader, StatusBadge, type Status } from "@esg/ui";
import { Check, Minus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { tableClass, tdClass, thClass } from "@/components/amount";
import { FormMessage, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { billingSummary, listInvoices } from "@/lib/billing";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { openPortalAction, startCheckoutAction } from "./actions";

const ACCESS_TONE: Record<AccessState, Status> = {
  trial: "neutral",
  active: "good",
  past_due: "warning",
  trial_ended: "critical",
  inactive: "critical",
};
const ERRORS = ["not_configured", "failed", "eik_missing"] as const;
const PLAN_FEATURES = ["passport", "vsmeBasic", "shareLinks", "actionPlan"] as const;

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const user = (await getUser())!;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (!active) return null; // the layout sends people without an organisation to onboarding
  const t = await getTranslations("billing");
  const supabase = await createClient();
  const org = active.organizationId;
  const isOwner = can(active.role, "billing.manage");
  const configured = isStripeConfigured();
  const [summary, invoices] = await Promise.all([
    billingSummary(supabase, org),
    isOwner ? listInvoices(supabase, org) : Promise.resolve([]),
  ]);
  const sub = summary.subscription;
  const error = ERRORS.find((e) => e === query.error);
  const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";
  const money = (cents: number) => formatMoney(cents / 100, locale);
  const subscribed = sub?.hasStripeSubscription === true && summary.access !== "inactive";
  const planName = sub ? t(`plans.${sub.plan}.name`) : "—";

  if (active.organizationType !== "sme") {
    return (
      <>
        <PageHeader title={t("title")} description={t("description")} />
        <Card>
          <CardBody>
            <p className="text-sm text-secondary">{t("notSme")}</p>
          </CardBody>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {query.checkout === "success" ? (
        <FormMessage tone="info">{t("checkout.success")}</FormMessage>
      ) : null}
      {query.checkout === "cancel" ? (
        <FormMessage tone="info">{t("checkout.cancel")}</FormMessage>
      ) : null}
      {error ? (
        <FormMessage tone="error">
          {t(`errors.${error}`)}{" "}
          {error === "eik_missing" ? (
            <Link href="/setup/company" className={linkClass}>
              {t("errors.eikFix")}
            </Link>
          ) : null}
        </FormMessage>
      ) : null}

      <Card>
        <CardHeader title={t("current.title")} />
        <CardBody className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-lg font-semibold">{planName}</span>
            <StatusBadge status={ACCESS_TONE[summary.access]}>
              {t(`access.${summary.access}`, { days: summary.trialDaysLeft })}
            </StatusBadge>
          </div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            {summary.access === "trial" && sub?.trialEndsAt ? (
              <>
                <dt className="text-secondary">{t("current.trialEnds")}</dt>
                <dd>{formatDate(sub.trialEndsAt, locale)}</dd>
              </>
            ) : null}
            {sub?.hasStripeSubscription && sub.currentPeriodEnd ? (
              <>
                <dt className="text-secondary">
                  {sub.cancelAtPeriodEnd ? t("current.endsOn") : t("current.renewsOn")}
                </dt>
                <dd>{formatDate(sub.currentPeriodEnd, locale)}</dd>
              </>
            ) : null}
            {summary.interval ? (
              <>
                <dt className="text-secondary">{t("current.interval")}</dt>
                <dd>{t(`interval.${summary.interval}`)}</dd>
              </>
            ) : null}
            <dt className="text-secondary">{t("current.people")}</dt>
            <dd>
              {t("current.peopleUsed", {
                used: summary.membersUsed,
                limit: summary.membersLimit,
              })}
            </dd>
          </dl>
          <p className="text-sm text-secondary">{t(`explain.${summary.access}`)}</p>
          {!isOwner ? <p className="text-sm text-secondary">{t("onlyOwner")}</p> : null}
          {isOwner && subscribed ? (
            <form action={openPortalAction}>
              <input type="hidden" name="locale" value={locale} />
              <SubmitButton variant="secondary" disabled={!configured}>
                {t("manage")}
              </SubmitButton>
            </form>
          ) : null}
        </CardBody>
      </Card>

      {isOwner && !subscribed ? (
        <section aria-labelledby="plans-title" className="flex flex-col gap-3">
          <h2 id="plans-title" className="text-lg font-semibold">
            {t("plansTitle")}
          </h2>
          {!configured ? <FormMessage tone="info">{t("errors.not_configured")}</FormMessage> : null}
          <div className="grid gap-4 md:grid-cols-2">
            {(["starter", "growth"] as PaidPlan[]).map((plan) => (
              <Card key={plan}>
                <CardHeader title={t(`plans.${plan}.name`)} />
                <CardBody className="flex flex-col gap-4">
                  <p className="text-sm text-secondary">{t(`plans.${plan}.tagline`)}</p>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    <li className="flex items-center gap-2">
                      <Check aria-hidden="true" className="size-4 text-status-good" />
                      {t("features.members", { count: LIMITS[plan].members })}
                    </li>
                    {PLAN_FEATURES.map((f) => {
                      const on = LIMITS[plan].features[f];
                      return (
                        <li
                          key={f}
                          className={`flex items-center gap-2 ${on ? "" : "text-secondary"}`}
                        >
                          {on ? (
                            <Check aria-hidden="true" className="size-4 text-status-good" />
                          ) : (
                            <Minus aria-hidden="true" className="size-4" />
                          )}
                          <span className="sr-only">
                            {on ? t("features.included") : t("features.notIncluded")}
                          </span>
                          {t(`features.${f}`)}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-auto flex flex-col gap-2">
                    {PRICES.filter((p) => p.plan === plan).map((p) => (
                      <form
                        key={p.lookupKey}
                        action={startCheckoutAction}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                      >
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="price" value={p.lookupKey} />
                        <div className="text-sm">
                          <p className="font-semibold">
                            {t(`price.${p.interval}`, { amount: money(p.amountCents) })}
                          </p>
                          {p.interval === "year" ? (
                            <p className="text-secondary">
                              {t("price.perMonth", { amount: money(monthlyCents(p)) })}
                            </p>
                          ) : null}
                        </div>
                        <SubmitButton size="sm" disabled={!configured}>
                          {t("choose", {
                            plan: t(`plans.${plan}.name`),
                            interval: t(`interval.${p.interval}`),
                          })}
                        </SubmitButton>
                      </form>
                    ))}
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
          <p className="text-sm text-secondary">{t("vatNote")}</p>
        </section>
      ) : null}

      {isOwner ? (
        <Card>
          <CardHeader title={t("invoices.title")} />
          <CardBody className="flex flex-col gap-3">
            <p className="text-sm text-secondary">{t("invoices.description")}</p>
            {invoices.length === 0 ? (
              <p className="text-sm text-secondary">{t("invoices.empty")}</p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th className={thClass}>{t("invoices.number")}</th>
                      <th className={thClass}>{t("invoices.date")}</th>
                      <th className={`${thClass} text-right`}>{t("invoices.total")}</th>
                      <th className={thClass}>{t("invoices.download")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className={`${tdClass} font-mono tabular-nums`}>
                          {inv.number}
                          {inv.kind === "credit_note" ? ` · ${t("invoices.creditNote")}` : ""}
                        </td>
                        <td className={tdClass}>{formatDate(inv.issue_date, locale)}</td>
                        <td className={`${tdClass} text-right tabular-nums`}>
                          {money(Number(inv.total_cents))}
                        </td>
                        <td className={tdClass}>
                          <div className="flex flex-wrap gap-3">
                            {(["bg", "en"] as const).map((l) => (
                              <a
                                key={l}
                                href={`/api/invoices/${inv.id}/pdf?locale=${l}`}
                                className={linkClass}
                                download
                              >
                                {t(`invoices.pdf.${l}`)}
                              </a>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
