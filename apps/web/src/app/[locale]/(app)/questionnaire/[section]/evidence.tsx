"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { uploadEvidence } from "../actions";

export function EvidenceUpload({ section, year }: { section: string; year: number }) {
  const t = useTranslations("questionnaire.evidence");
  const tErrors = useTranslations("errors");
  const tq = useTranslations("questionnaire");
  const [state, action] = useActionState(uploadEvidence, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="section" value={section} />
      <input type="hidden" name="year" value={year} />
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t("choose")}</span>
        <input
          type="file"
          name="file"
          required
          accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.txt,.xlsx,.xls,.docx,.doc"
          className="text-sm file:mr-3 file:rounded-[var(--radius-input)] file:border file:border-border-strong file:bg-surface-1 file:px-3 file:py-1.5 file:text-sm"
        />
        <span className="text-secondary">{t("hint")}</span>
      </label>
      <div>
        <SubmitButton variant="secondary" size="sm">
          {t("upload")}
        </SubmitButton>
      </div>
      {state.error ? (
        <FormMessage tone="error">
          {state.error.startsWith("questionnaire.")
            ? tq(state.error.slice("questionnaire.".length))
            : tErrors(state.error)}
        </FormMessage>
      ) : null}
      {state.uploaded ? (
        <p role="status" className="text-sm text-secondary">
          {t("uploaded", { name: state.uploaded })}
        </p>
      ) : null}
    </form>
  );
}
