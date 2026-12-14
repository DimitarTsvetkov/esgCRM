"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { claimRequest } from "./actions";

export function ClaimForm({
  token,
  orgs,
  defaultOrg,
}: {
  token: string;
  orgs: { id: string; name: string }[];
  defaultOrg: string;
}) {
  const t = useTranslations("claim");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(claimRequest, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      {orgs.length > 1 ? (
        <Field label={t("company")}>
          <select name="org" defaultValue={defaultOrg} className={inputClass}>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <input type="hidden" name="org" value={orgs[0]!.id} />
      )}
      <SubmitButton>
        {orgs.length > 1 ? t("add") : t("addTo", { name: orgs[0]!.name })}
      </SubmitButton>
    </form>
  );
}
