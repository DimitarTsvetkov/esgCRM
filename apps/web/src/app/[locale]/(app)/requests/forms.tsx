"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { decideRequest, sendRequest, type RequestState } from "./actions";

function useErrors(state: RequestState) {
  const tErrors = useTranslations("errors");
  const fe = state.fieldErrors ?? {};
  return {
    banner: state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null,
    field: (name: string) => (fe[name] ? tErrors(fe[name]) : undefined),
    invalid: (name: string) => (fe[name] ? true : undefined),
    value: (name: string, fallback: string) => state.values?.[name] ?? fallback,
  };
}

export function RequestForm({
  accountId,
  years,
  defaultYear,
  defaultDue,
  minDue,
}: {
  accountId: string;
  years: number[];
  defaultYear: number;
  defaultDue: string;
  minDue: string;
}) {
  const t = useTranslations("requests.form");
  const tTemplates = useTranslations("requests.templates");
  const locale = useLocale();
  const [state, action] = useActionState(sendRequest, {});
  const errors = useErrors(state);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="accountId" value={accountId} />
      {errors.banner}
      {state.ok ? <FormMessage tone="info">{t("sent")}</FormMessage> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("template")} hint={t("templateHint")} error={errors.field("template")}>
          <select
            name="template"
            defaultValue={errors.value("template", "carbon_snapshot")}
            className={inputClass}
          >
            <option value="carbon_snapshot">{tTemplates("carbon_snapshot")}</option>
            <option value="vsme_basic">{tTemplates("vsme_basic")}</option>
          </select>
        </Field>
        <Field label={t("year")} error={errors.field("reportingYear")}>
          <select
            name="reportingYear"
            defaultValue={errors.value("reportingYear", String(defaultYear))}
            className={inputClass}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("due")} error={errors.field("dueDate")}>
          <input
            name="dueDate"
            type="date"
            required
            min={minDue}
            defaultValue={errors.value("dueDate", defaultDue)}
            aria-invalid={errors.invalid("dueDate")}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label={t("message")} hint={t("messageHint")} error={errors.field("message")}>
        <textarea
          name="message"
          rows={3}
          maxLength={2000}
          defaultValue={errors.value("message", "")}
          className={`${inputClass} h-auto py-2`}
        />
      </Field>
      <div className="flex justify-end">
        <SubmitButton size="sm">{t("send")}</SubmitButton>
      </div>
    </form>
  );
}

/** Accept / reject for a submitted answer, or withdraw for an open request. */
export function DecideForms({
  id,
  accountId,
  mode,
}: {
  id: string;
  accountId: string;
  mode: "review" | "withdraw";
}) {
  const t = useTranslations("requests.decide");
  const locale = useLocale();
  const [state, action] = useActionState(decideRequest, {});
  const errors = useErrors(state);
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="accountId" value={accountId} />
    </>
  );
  if (mode === "withdraw") {
    return (
      <form action={action} className="flex flex-col gap-2">
        {hidden}
        <input type="hidden" name="action" value="withdraw" />
        {errors.banner}
        <div>
          <SubmitButton variant="ghost" size="sm">
            {t("withdraw")}
          </SubmitButton>
        </div>
      </form>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {errors.banner}
      <form action={action}>
        {hidden}
        <input type="hidden" name="action" value="accept" />
        <SubmitButton size="sm">{t("accept")}</SubmitButton>
      </form>
      <details className="text-sm" open={errors.field("note") ? true : undefined}>
        <summary className="cursor-pointer font-medium text-brand-700">{t("rejectOpen")}</summary>
        <form action={action} className="mt-3 flex flex-col gap-3">
          {hidden}
          <input type="hidden" name="action" value="reject" />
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
            <SubmitButton variant="secondary" size="sm">
              {t("reject")}
            </SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}
