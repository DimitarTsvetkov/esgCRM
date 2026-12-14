import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Links to the legal texts and the score method, at the bottom of public pages. */
export async function LegalFooter() {
  const t = await getTranslations("legal");
  const links = [
    { href: "/legal/terms", label: t("pages.terms") },
    { href: "/legal/privacy", label: t("pages.privacy") },
    { href: "/legal/dpa", label: t("pages.dpa") },
    { href: "/legal/subprocessors", label: t("pages.subprocessors") },
    { href: "/methodology", label: t("methodology") },
  ];
  return (
    <footer className="px-6 py-4 text-xs text-secondary">
      <nav aria-label={t("footerLabel")}>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="underline-offset-4 hover:text-primary hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
