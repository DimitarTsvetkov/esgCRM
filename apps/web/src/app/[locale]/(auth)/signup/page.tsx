import type { Locale } from "@esg/i18n";
import { getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/errors";
import { getUser } from "@/lib/session";
import { SignUpForm } from "../auth-forms";

export default async function SignUpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = (await params).locale as Locale;
  const { next } = await searchParams;
  const nextPath = next ? safeNextPath(next) : undefined;
  if (await getUser()) redirect({ href: nextPath ?? "/dashboard", locale });
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("signUpTitle")}</h1>
        <p className="text-sm text-secondary">{t("signUpSubtitle")}</p>
      </header>
      <SignUpForm next={nextPath} />
      <p className="text-sm text-secondary">
        {t("haveAccount")}{" "}
        <Link
          href={{ pathname: "/login", query: nextPath ? { next: nextPath } : {} }}
          className="font-medium text-brand-600 underline"
        >
          {t("signIn")}
        </Link>
      </p>
    </div>
  );
}
