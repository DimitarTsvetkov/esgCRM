"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { EMAIL_MODES, type EmailMode } from "@/lib/notifications-core";
import { saveEmailMode } from "./actions";

export function EmailSettingsForm({
  mode,
  organization,
}: {
  mode: EmailMode;
  organization: string;
}) {
  const t = useTranslations("notifications.settings");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(saveEmailMode, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-secondary">
          {t("description", { organization })}
        </legend>
        {EMAIL_MODES.map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input type="radio" name="emailMode" value={m} defaultChecked={m === mode} />
            {t(m)}
          </label>
        ))}
      </fieldset>
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      {state.ok ? <FormMessage tone="info">{t("saved")}</FormMessage> : null}
      <div>
        <SubmitButton variant="secondary">{t("save")}</SubmitButton>
      </div>
    </form>
  );
}
