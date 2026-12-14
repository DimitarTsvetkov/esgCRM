import { formatDate, type Locale } from "@esg/i18n";
import { buttonVariants } from "@esg/ui";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CenteredPage } from "@/components/centered-page";
import { Link } from "@/i18n/navigation";
import { partnerWorkspaces } from "@/lib/features";
import {
  isRequestStatus,
  isRequestTemplate,
  isRequestToken,
  OPEN_STATUSES,
} from "@/lib/requests-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

/** The page behind a request link: who asks for what, then add it to your company's inbox. */
export default async function RequestLinkPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  if (!partnerWorkspaces()) notFound();
  const { locale: l, token } = await params;
  const locale = l as Locale;
  const t = await getTranslations("claim");
  const tReq = await getTranslations("requests");
  const tAuth = await getTranslations("auth");
  const supabase = await createClient();
  const { data } = isRequestToken(token)
    ? await supabase.rpc("get_data_request", { token })
    : { data: null };
  const row = (Array.isArray(data) ? data[0] : null) as
    | {
        requester_name: string;
        template: string;
        reporting_year: number;
        due_date: string | null;
        status: string;
        claimed: boolean;
      }
    | null
    | undefined;
  const user = await getUser();
  const next = `/r/${token}`;

  let body;
  if (!row || !isRequestTemplate(row.template) || !isRequestStatus(row.status)) {
    body = <p>{t("notFound")}</p>;
  } else {
    const intro = (
      <>
        <p>
          {t("intro", {
            name: row.requester_name,
            template: tReq(`templates.${row.template}`),
            year: row.reporting_year,
          })}
        </p>
        {row.due_date ? (
          <p className="text-sm text-secondary">
            {tReq("dueOn", { date: formatDate(row.due_date, locale) })}
          </p>
        ) : null}
      </>
    );
    const whatHappens = <p className="text-sm text-secondary">{t("whatHappens")}</p>;
    if (row.claimed) {
      body = (
        <>
          {intro}
          <p className="text-sm">{t("claimed")}</p>
          {user ? (
            <div>
              <Link href="/inbox" className={linkClass}>
                {t("openInbox")}
              </Link>
            </div>
          ) : null}
        </>
      );
    } else if (!OPEN_STATUSES.includes(row.status)) {
      body = (
        <>
          {intro}
          <p className="text-sm">{t("closed")}</p>
        </>
      );
    } else if (!user) {
      body = (
        <>
          {intro}
          {whatHappens}
          <p className="text-sm">{t("signIn")}</p>
          <div className="flex gap-3">
            <Link href={{ pathname: "/login", query: { next } }} className={buttonVariants()}>
              {tAuth("signIn")}
            </Link>
            <Link
              href={{ pathname: "/signup", query: { next } }}
              className={buttonVariants({ variant: "secondary" })}
            >
              {tAuth("signUp")}
            </Link>
          </div>
        </>
      );
    } else {
      const memberships = await getMemberships(user.id);
      const eligible = memberships.filter(
        (m) => m.organizationType === "sme" && (m.role === "owner" || m.role === "admin"),
      );
      const active = await getActiveMembership(memberships);
      body = (
        <>
          {intro}
          {whatHappens}
          {eligible.length === 0 ? (
            <>
              <p className="text-sm">
                {memberships.some((m) => m.organizationType === "sme")
                  ? t("ownersOnly")
                  : t("noCompany")}
              </p>
              {memberships.some((m) => m.organizationType === "sme") ? null : (
                <div>
                  <Link href="/onboarding" className={buttonVariants()}>
                    {t("createCompany")}
                  </Link>
                </div>
              )}
            </>
          ) : (
            <ClaimForm
              token={token}
              orgs={eligible.map((m) => ({ id: m.organizationId, name: m.organizationName }))}
              defaultOrg={
                eligible.some((m) => m.organizationId === active?.organizationId)
                  ? active!.organizationId
                  : eligible[0]!.organizationId
              }
            />
          )}
        </>
      );
    }
  }

  return (
    <CenteredPage>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {body}
    </CenteredPage>
  );
}
