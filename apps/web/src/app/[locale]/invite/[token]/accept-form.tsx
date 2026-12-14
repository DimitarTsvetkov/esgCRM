"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { acceptInvitation } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  const t = useTranslations("invite");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(acceptInvitation, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      <SubmitButton>{t("accept")}</SubmitButton>
    </form>
  );
}
