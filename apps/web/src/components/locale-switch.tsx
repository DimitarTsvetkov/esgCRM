"use client";

import { LOCALES } from "@esg/i18n";
import { cn } from "@esg/ui";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

export function LocaleSwitch() {
  const t = useTranslations("common");
  const pathname = usePathname();
  const current = useLocale();
  return (
    <nav
      aria-label={t("language")}
      className="flex rounded-full border border-border bg-surface-1 p-0.5 text-xs font-medium"
    >
      {LOCALES.map((locale) => (
        <Link
          key={locale}
          href={pathname}
          locale={locale}
          lang={locale}
          aria-current={locale === current ? "true" : undefined}
          title={t(`languages.${locale}`)}
          className={cn(
            "rounded-full px-2.5 py-1 uppercase",
            locale === current ? "bg-brand-50 text-brand-600" : "text-secondary hover:text-primary",
          )}
        >
          {locale}
          <span className="sr-only"> ({t(`languages.${locale}`)})</span>
        </Link>
      ))}
    </nav>
  );
}
