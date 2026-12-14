import { Leaf } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LegalFooter } from "./legal-footer";
import { LocaleSwitch } from "./locale-switch";
import { ThemeSwitch } from "./theme-switch";

/** Frame for pages outside the app: sign-in, onboarding, invitations. */
export async function CenteredPage({
  children,
  width = "md",
}: {
  children: ReactNode;
  width?: "md" | "lg";
}) {
  const t = await getTranslations("common");
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <span className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-on-brand">
            <Leaf aria-hidden="true" className="size-4" />
          </span>
          {t("appName")}
        </span>
        <div className="flex items-center gap-3">
          <ThemeSwitch />
          <LocaleSwitch />
        </div>
      </header>
      <main
        id="main"
        className={`mx-auto flex w-full flex-1 flex-col justify-center px-4 pb-16 ${width === "lg" ? "max-w-lg" : "max-w-md"}`}
      >
        <div className="flex flex-col gap-6 rounded-[var(--radius-card)] border border-border bg-surface-1 p-8 shadow-sm">
          {children}
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
