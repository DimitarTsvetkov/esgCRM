import { isDraftVersion, LEGAL_VERSIONS } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Leaf } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LegalFooter } from "@/components/legal-footer";
import { LegalText } from "@/components/legal-text";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { Link } from "@/i18n/navigation";
import { legalBlocks } from "@/lib/legal";
import { isLegalPage } from "@/lib/legal-core";

type Params = Promise<{ locale: string; doc: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { doc } = await params;
  if (!isLegalPage(doc)) return {};
  const t = await getTranslations("legal");
  return { title: t(`pages.${doc}`) };
}

/** Public: terms, privacy notice, data processing agreement and sub-processors. */
export default async function LegalPage({ params }: { params: Params }) {
  const { locale, doc } = await params;
  if (!isLegalPage(doc)) notFound();
  const t = await getTranslations("legal");
  const tCommon = await getTranslations("common");
  const version = doc === "subprocessors" ? LEGAL_VERSIONS.dpa : LEGAL_VERSIONS[doc];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-on-brand">
            <Leaf aria-hidden="true" className="size-4" />
          </span>
          {tCommon("appName")}
        </Link>
        <div className="flex items-center gap-3">
          <ThemeSwitch />
          <LocaleSwitch />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 pb-16">
        <h1 className="text-2xl font-semibold">{t(`pages.${doc}`)}</h1>
        <p className="text-sm text-secondary">{t("version", { version })}</p>
        {isDraftVersion(version) ? (
          <p
            role="note"
            className="rounded-[var(--radius-card)] border border-danger-600/40 bg-danger-50 p-4 text-sm"
          >
            {t("draftNotice")}
          </p>
        ) : null}
        <LegalText blocks={legalBlocks(doc, locale as Locale)} />
      </main>
      <LegalFooter />
    </div>
  );
}
