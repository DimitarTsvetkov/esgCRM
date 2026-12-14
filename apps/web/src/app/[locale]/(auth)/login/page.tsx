import type { Locale } from "@esg/i18n";
import { getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/errors";
import { getUser } from "@/lib/session";
import { LoginForms } from "../auth-forms";

const KNOWN_ERRORS = new Set(["auth.callbackFailed", "auth.providerDisabled", "generic"]);

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const locale = (await params).locale as Locale;
  const { next, error } = await searchParams;
  const nextPath = next ? safeNextPath(next) : undefined;
  if (await getUser()) redirect({ href: nextPath ?? "/dashboard", locale });
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-secondary">{t("subtitle")}</p>
      </header>
      <LoginForms
        next={nextPath}
        initialError={error && KNOWN_ERRORS.has(error) ? error : undefined}
      />
      <p className="text-sm text-secondary">
        {t("noAccount")}{" "}
        <Link
          href={{ pathname: "/signup", query: nextPath ? { next: nextPath } : {} }}
          className="font-medium text-brand-600 underline"
        >
          {t("signUp")}
        </Link>
      </p>
    </div>
  );
}
