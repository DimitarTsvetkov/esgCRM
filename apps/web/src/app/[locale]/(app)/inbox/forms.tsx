"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { respondRequest, type RespondState } from "./actions";

function useErrors(state: RespondState) {
  const tErrors = useTranslations("errors");
  const fe = state.fieldErrors ?? {};
  return {
    banner: state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null,
    field: (name: string) => (fe[name] ? tErrors(fe[name]) : undefined),
    invalid: (name: string) => (fe[name] ? true : undefined),
    value: (name: string, fallback: string) => state.values?.[name] ?? fallback,
  };
}

function Hidden({ id, action }: { id: string; action: string }) {
  const locale = useLocale();
  return (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
    </>
  );
}

export function StartForm({ id }: { id: string }) {
  const t = useTranslations("inbox.answer");
  const [state, action] = useActionState(respondRequest, {});
  const errors = useErrors(state);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Hidden id={id} action="start" />
      {errors.banner}
      <div>
        <SubmitButton variant="secondary" size="sm">
          {t("start")}
        </SubmitButton>
      </div>
    </form>
  );
}

export interface PassportOption {
  id: string;
  label: string;
  year: number;
}

export function SubmitForm({
  id,
  passports,
  year,
}: {
  id: string;
  passports: PassportOption[];
  year: number;
}) {
  const t = useTranslations("inbox.answer");
  const [state, action] = useActionState(respondRequest, {});
  const errors = useErrors(state);
  const preferred = passports.find((p) => p.year === year) ?? passports[0];
  return (
    <form action={action} className="flex flex-col gap-3">
      <Hidden id={id} action="submit" />
      {errors.banner}
      <Field
        label={t("passport")}
        hint={preferred && preferred.year !== year ? t("otherYear", { year }) : t("passportHint")}
        error={errors.field("report")}
      >
        <select
          name="report"
          required
          defaultValue={errors.value("report", preferred?.id ?? "")}
          aria-invalid={errors.invalid("report")}
          className={inputClass}
        >
          {passports.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" value="1" required className="mt-1" />
        <span>{t("consent")}</span>
      </label>
      <div>
        <SubmitButton size="sm">{t("submit")}</SubmitButton>
      </div>
    </form>
  );
}

export function DeclineForm({ id }: { id: string }) {
  const t = useTranslations("inbox.answer");
  const [state, action] = useActionState(respondRequest, {});
  const errors = useErrors(state);
  return (
    <details className="text-sm" open={errors.field("note") ? true : undefined}>
      <summary className="cursor-pointer font-medium text-danger-600">{t("declineOpen")}</summary>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <Hidden id={id} action="decline" />
        {errors.banner}
        <Field label={t("reason")} hint={t("reasonHint")} error={errors.field("note")}>
          <textarea
            name="note"
            rows={3}
            maxLength={1000}
            defaultValue={errors.value("note", "")}
            aria-invalid={errors.invalid("note")}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
        <div>
          <SubmitButton variant="danger" size="sm">
            {t("decline")}
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
