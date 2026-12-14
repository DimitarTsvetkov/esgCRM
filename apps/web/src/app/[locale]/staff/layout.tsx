import { canStaff } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { LogOut } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SubmitButton } from "@/components/form";
import { LocaleSwitch } from "@/components/locale-switch";
import { StaffFrame } from "@/components/staff-frame";
import { ThemeSwitch } from "@/components/theme-switch";
import { Link, redirect } from "@/i18n/navigation";
import { getStaffRole, getUser } from "@/lib/session";
import { signOut } from "../(auth)/actions";

// The staff console: only our own team (platform_staff). Everyone else gets "not found".
export default async function StaffLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = (await params).locale as Locale;
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale });
  const role = await getStaffRole(user.id);
  if (!role) notFound();
  const t = await getTranslations("staff");
  const tCommon = await getTranslations("common");
  const tRoles = await getTranslations("staff.roles");
  const name = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  return (
    <StaffFrame
      showStaff={canStaff(role, "staff.view")}
      showLog={canStaff(role, "log.view")}
      showFeedback={canStaff(role, "feedback.view")}
      topBar={
        <>
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-primary">
            {tRoles(role)}
          </span>
          <Link
            href="/dashboard"
            className="text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            {t("toApp")}
          </Link>
          <ThemeSwitch />
          <LocaleSwitch />
          <span className="hidden max-w-40 truncate text-sm text-secondary lg:inline" title={name}>
            {name}
          </span>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <SubmitButton variant="ghost" size="sm">
              <LogOut aria-hidden="true" />
              <span className="hidden sm:inline">{tCommon("signOut")}</span>
              <span className="sr-only sm:hidden">{tCommon("signOut")}</span>
            </SubmitButton>
          </form>
        </>
      }
    >
      {children}
    </StaffFrame>
  );
}
