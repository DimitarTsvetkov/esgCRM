import { isRole } from "@esg/auth";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@esg/ui";
import { CenteredPage } from "@/components/centered-page";
import { Link } from "@/i18n/navigation";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AcceptForm } from "./accept-form";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation", { token });
  const invitation = (Array.isArray(data) ? data[0] : null) as
    { organization_name: string; role: string; email: string; status: string } | null | undefined;
  const user = await getUser();
  const t = await getTranslations("invite");
  const tRoles = await getTranslations("roles");
  const tAuth = await getTranslations("auth");
  const next = `/invite/${token}`;

  let body;
  if (!invitation || !isRole(invitation.role)) {
    body = <p>{t("status.notFound")}</p>;
  } else if (invitation.status !== "pending") {
    body = <p>{t(`status.${invitation.status as "accepted" | "revoked" | "expired"}`)}</p>;
  } else {
    body = (
      <>
        <p>{t("description", { role: tRoles(invitation.role), email: invitation.email })}</p>
        {user ? (
          <AcceptForm token={token} />
        ) : (
          <>
            <p className="text-sm text-secondary">
              {t("signInToAccept", { email: invitation.email })}
            </p>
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
        )}
      </>
    );
  }

  return (
    <CenteredPage>
      <h1 className="text-2xl font-semibold">
        {t("title", { organization: invitation?.organization_name ?? "ESG CRM" })}
      </h1>
      {body}
    </CenteredPage>
  );
}
