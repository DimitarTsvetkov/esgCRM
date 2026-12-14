import { getTranslations } from "next-intl/server";
import { Field, inputClass, SubmitButton } from "@/components/form";
import { lookupCode } from "./actions";

export async function LookupForm({
  locale,
  error,
}: {
  locale: string;
  error?: string | undefined;
}) {
  const t = await getTranslations("verify");
  return (
    <form action={lookupCode} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <Field label={t("code")} hint={t("codeHint")} error={error}>
        <input
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          className={`${inputClass} font-mono tracking-wider uppercase`}
        />
      </Field>
      <SubmitButton>{t("action")}</SubmitButton>
    </form>
  );
}
