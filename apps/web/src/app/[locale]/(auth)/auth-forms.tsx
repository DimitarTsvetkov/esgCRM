"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { type AuthState, sendMagicLink, signIn, signInWithGoogle, signUp } from "./actions";

function Hidden({ next }: { next?: string | undefined }) {
  const locale = useLocale();
  return (
    <>
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
    </>
  );
}

function Feedback({ state }: { state: AuthState }) {
  const tErrors = useTranslations("errors");
  const t = useTranslations("auth");
  if (state.error) return <FormMessage tone="error">{tErrors(state.error)}</FormMessage>;
  if (state.info)
    return <FormMessage tone="info">{t(state.info.key, { email: state.info.email })}</FormMessage>;
  return null;
}

export function LoginForms({
  next,
  initialError,
}: {
  next?: string | undefined;
  initialError?: string | undefined;
}) {
  const t = useTranslations("auth");
  const [passwordState, passwordAction] = useActionState(signIn, { error: initialError });
  const [linkState, linkAction] = useActionState(sendMagicLink, {});
  return (
    <div className="flex flex-col gap-6">
      <form
        key={passwordState.attempt ?? 0}
        action={passwordAction}
        className="flex flex-col gap-4"
      >
        <Hidden next={next} />
        <Feedback state={passwordState} />
        <Field label={t("email")}>
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={passwordState.values?.email}
            className={inputClass}
          />
        </Field>
        <Field label={t("password")}>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
          />
        </Field>
        <SubmitButton>{t("signIn")}</SubmitButton>
      </form>

      <Divider label={t("or")} />

      <form action={linkAction} className="flex flex-col gap-3">
        <Hidden next={next} />
        <Feedback state={linkState} />
        <Field label={t("email")}>
          <input name="email" type="email" autoComplete="email" required className={inputClass} />
        </Field>
        <SubmitButton variant="secondary">{t("magicLink")}</SubmitButton>
      </form>

      <form action={signInWithGoogle} className="flex flex-col">
        <Hidden next={next} />
        <SubmitButton variant="secondary">{t("google")}</SubmitButton>
      </form>
    </div>
  );
}

export function SignUpForm({ next }: { next?: string | undefined }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(signUp, {});
  return (
    <div className="flex flex-col gap-6">
      <form key={state.attempt ?? 0} action={action} className="flex flex-col gap-4">
        <Hidden next={next} />
        <Feedback state={state} />
        <Field label={t("fullName")}>
          <input
            name="fullName"
            autoComplete="name"
            required
            defaultValue={state.values?.fullName}
            className={inputClass}
          />
        </Field>
        <Field label={t("email")}>
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.values?.email}
            className={inputClass}
          />
        </Field>
        <Field label={t("password")} hint={t("passwordHint")}>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            className={inputClass}
          />
        </Field>
        <LegalCheckbox name="acceptTerms" defaultChecked={state.values?.acceptTerms} />
        <SubmitButton>{t("signUp")}</SubmitButton>
      </form>
      <Divider label={t("or")} />
      <form action={signInWithGoogle} className="flex flex-col">
        <Hidden next={next} />
        <SubmitButton variant="secondary">{t("google")}</SubmitButton>
      </form>
    </div>
  );
}

/** Required tick: "I accept the terms and have read the privacy notice", with links. */
export function LegalCheckbox({
  name,
  doc = "terms",
  defaultChecked,
}: {
  name: string;
  doc?: "terms" | "dpa";
  defaultChecked?: boolean | undefined;
}) {
  const t = useTranslations("legal");
  const locale = useLocale();
  const link = (path: string) =>
    function LegalLink(chunks: ReactNode) {
      return (
        <a
          href={`/${locale}/legal/${path}`}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-brand-700 underline underline-offset-4"
        >
          {chunks}
        </a>
      );
    };
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        value="on"
        required
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 shrink-0 accent-brand-600"
      />
      <span>
        {doc === "dpa"
          ? t.rich("acceptDpa", { dpa: link("dpa") })
          : t.rich("acceptTerms", { terms: link("terms"), privacy: link("privacy") })}
      </span>
    </label>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-secondary" aria-hidden="true">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
