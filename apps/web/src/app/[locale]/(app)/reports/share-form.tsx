"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { createShareLink } from "./share-actions";

export interface PassportChoice {
  id: string;
  label: string;
}

export function ShareForm({
  passports,
  days,
  defaultDays,
}: {
  passports: PassportChoice[];
  days: readonly number[];
  defaultDays: number;
}) {
  const t = useTranslations("share.form");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(createShareLink, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  const fe = state.fieldErrors ?? {};
  const err = (k: string) => (fe[k] ? tErrors(fe[k]) : undefined);
  const v = (k: string, d: string) => state.values?.[k] ?? d;
  return (
    <form ref={ref} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      {state.ok ? <FormMessage tone="info">{t("created")}</FormMessage> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("label")} hint={t("labelHint")} error={err("label")}>
          <input
            name="label"
            required
            maxLength={200}
            defaultValue={v("label", "")}
            aria-invalid={fe.label ? true : undefined}
            className={inputClass}
          />
        </Field>
        <Field label={t("passport")} error={err("report")}>
          <select
            name="report"
            defaultValue={v("report", passports[0]?.id ?? "")}
            className={inputClass}
          >
            {passports.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("expiry")} hint={t("expiryHint")} error={err("days")}>
          <select name="days" defaultValue={v("days", String(defaultDays))} className={inputClass}>
            {days.map((d) => (
              <option key={d} value={d}>
                {t("days", { count: d })}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div>
        <SubmitButton size="sm">{t("create")}</SubmitButton>
      </div>
    </form>
  );
}
