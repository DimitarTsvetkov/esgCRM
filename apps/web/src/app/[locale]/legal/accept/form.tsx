"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { LegalCheckbox } from "../../(auth)/auth-forms";
import { acceptPending } from "./actions";

export function AcceptForm({ terms, dpa }: { terms: boolean; dpa: boolean }) {
  const t = useTranslations("legal");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(acceptPending, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      {terms ? <LegalCheckbox name="acceptTerms" /> : null}
      {dpa ? <LegalCheckbox name="acceptDpa" doc="dpa" /> : null}
      <SubmitButton>{t("accept.submit")}</SubmitButton>
    </form>
  );
}
