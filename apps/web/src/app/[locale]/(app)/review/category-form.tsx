"use client";

import { CATEGORIES, type EsgCategory } from "@esg/factors/taxonomy";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { inputClass, SubmitButton } from "@/components/form";
import { saveCategory, type ReviewState } from "./actions";

const GROUPS: {
  key: "scope1" | "scope2" | "scope3" | "excluded" | "unknown";
  test: (c: EsgCategory) => boolean;
}[] = [
  { key: "scope1", test: (c) => c.scope === 1 },
  { key: "scope2", test: (c) => c.scope === 2 },
  { key: "scope3", test: (c) => c.scope === 3 },
  { key: "excluded", test: (c) => c.excluded },
  { key: "unknown", test: (c) => c.code === "unknown" },
];

/** The category picker for one payment, with "use for all payments to this counterparty". */
export function CategoryForm({
  id,
  current,
  counterparty,
  label,
  tab,
}: {
  id: string;
  current: string | null;
  counterparty: string | null;
  label: string;
  tab: string;
}) {
  const t = useTranslations("review");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(saveCategory, {} as ReviewState);
  return (
    <form action={action} className="flex min-w-56 flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="tab" value={tab} />
      <select
        name="category"
        defaultValue={current ?? "unknown"}
        aria-label={label}
        className={inputClass}
      >
        {GROUPS.map((g) => (
          <optgroup key={g.key} label={t(`groups.${g.key}`)}>
            {CATEGORIES.filter(g.test).map((c) => (
              <option key={c.code} value={c.code}>
                {locale === "bg" ? c.nameBg : c.nameEn}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {counterparty ? (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            name="applyToCounterparty"
            className="mt-0.5 size-4 accent-[var(--color-brand-600)]"
          />
          {t("applyToCounterparty", { counterparty })}
        </label>
      ) : null}
      <div className="flex items-center gap-2">
        <SubmitButton size="sm" variant="secondary">
          {t("save")}
        </SubmitButton>
        <span role="status" className="text-xs">
          {state.status === "saved"
            ? state.message === "savedRule"
              ? t("savedRule", { count: state.count ?? 0 })
              : t("saved")
            : state.status === "error"
              ? tErrors(state.message as "generic")
              : null}
        </span>
      </div>
    </form>
  );
}
