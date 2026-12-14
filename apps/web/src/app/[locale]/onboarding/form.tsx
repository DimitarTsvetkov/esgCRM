"use client";

import { cn } from "@esg/ui";
import { Building, Briefcase, Landmark, ShoppingCart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { LegalCheckbox } from "../(auth)/auth-forms";
import { createOrganization } from "../org-actions";

const TYPES = [
  { value: "sme", icon: Building },
  { value: "partner", icon: Briefcase },
  { value: "bank", icon: Landmark },
  { value: "buyer", icon: ShoppingCart },
] as const;

export function CreateOrganizationForm({
  types,
  needsTerms,
}: {
  types: string[];
  needsTerms: boolean;
}) {
  const t = useTranslations("onboarding");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(createOrganization, {});
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      <Field label={t("legalName")} hint={t("legalNameHint")}>
        <input name="legalName" required minLength={2} maxLength={300} className={inputClass} />
      </Field>
      {types.length === 1 ? <input type="hidden" name="type" value={types[0]} /> : null}
      <fieldset hidden={types.length === 1} className="flex flex-col gap-2 text-sm">
        <legend className="mb-2 font-medium text-primary">{t("type")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TYPES.filter((x) => types.includes(x.value)).map(({ value, icon: Icon }) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 p-3",
                "has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
              )}
            >
              <input
                type="radio"
                name="type"
                value={value}
                defaultChecked={value === "sme"}
                className="sr-only"
              />
              <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-600" />
              <span>{t(`types.${value}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-3">
        {needsTerms ? <LegalCheckbox name="acceptTerms" /> : null}
        <LegalCheckbox name="acceptDpa" doc="dpa" />
      </div>
      <SubmitButton>{t("submit")}</SubmitButton>
    </form>
  );
}
