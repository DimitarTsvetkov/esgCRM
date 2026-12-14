"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { sendFeedback } from "./actions";

const KINDS = ["problem", "idea", "question", "praise"] as const;

export function FeedbackForm({ page }: { page: string }) {
  const t = useTranslations("feedback");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(sendFeedback, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      <Field label={t("kind")}>
        <select name="kind" defaultValue="idea" className={inputClass}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kinds.${k}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("message")} hint={t("messageHint")}>
        <textarea
          name="message"
          required
          minLength={3}
          maxLength={4000}
          rows={6}
          className={inputClass}
        />
      </Field>
      <Field label={t("page")} hint={t("pageHint")}>
        <input name="page" defaultValue={page} maxLength={300} className={inputClass} />
      </Field>
      <Field label={t("rating")}>
        <select name="rating" defaultValue="" className={inputClass}>
          <option value="">{t("ratingNone")}</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {t("ratingValue", { value: n })}
            </option>
          ))}
        </select>
      </Field>
      <SubmitButton className="self-start">{t("send")}</SubmitButton>
    </form>
  );
}
