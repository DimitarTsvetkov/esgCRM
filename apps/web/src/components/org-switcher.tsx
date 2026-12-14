"use client";

import { Building2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef } from "react";
import { switchOrganization } from "@/app/[locale]/org-actions";
import { usePathname } from "@/i18n/navigation";

/** Switches the active organisation as soon as another one is picked. */
export function OrgSwitcher({
  memberships,
  activeId,
}: {
  memberships: { organizationId: string; organizationName: string }[];
  activeId: string;
}) {
  const t = useTranslations("app");
  const locale = useLocale();
  const form = useRef<HTMLFormElement>(null);
  const pathname = usePathname();
  const id = useId();
  return (
    <form ref={form} action={switchOrganization} className="flex min-w-0 items-center gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="returnTo" value={pathname} />
      <Building2 aria-hidden="true" className="size-4 shrink-0 text-secondary" />
      <label htmlFor={id} className="sr-only">
        {t("switchOrganization")}
      </label>
      <select
        id={id}
        name="organizationId"
        defaultValue={activeId}
        onChange={() => form.current?.requestSubmit()}
        className="h-9 max-w-56 truncate rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-2 text-sm text-primary"
      >
        {memberships.map((m) => (
          <option key={m.organizationId} value={m.organizationId}>
            {m.organizationName}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit">{t("switchOrganization")}</button>
      </noscript>
    </form>
  );
}
