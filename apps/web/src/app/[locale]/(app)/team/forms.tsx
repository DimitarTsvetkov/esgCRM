"use client";

import { SECTIONS, type Role, type Section } from "@esg/auth";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { changeRole, createInvitation, removeMember, setSections } from "./actions";

export function InviteForm({ organizationId, roles }: { organizationId: string; roles: Role[] }) {
  const t = useTranslations("team");
  const tRoles = useTranslations("roles");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(createInvitation, {});
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-wrap items-end gap-4">
        <input type="hidden" name="organizationId" value={organizationId} />
        <input type="hidden" name="locale" value={locale} />
        <div className="min-w-64 flex-1">
          <Field label={t("invite.email")}>
            <input name="email" type="email" required autoComplete="off" className={inputClass} />
          </Field>
        </div>
        <Field label={t("invite.role")}>
          <select name="role" defaultValue="contributor" className={inputClass}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {tRoles(r)}
              </option>
            ))}
          </select>
        </Field>
        <SubmitButton>{t("invite.submit")}</SubmitButton>
      </form>
      <ul className="text-sm text-secondary">
        {roles.map((r) => (
          <li key={r}>
            <strong>{tRoles(r)}:</strong> {t(`roleHelp.${r}`)}
          </li>
        ))}
      </ul>
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      {state.link ? (
        <div className="flex flex-col gap-2">
          <FormMessage tone="info">
            {state.emailed
              ? t("invite.created", { email: state.email ?? "" })
              : t("invite.notEmailed", { email: state.email ?? "" })}
          </FormMessage>
          <div className="flex gap-2">
            <input
              readOnly
              value={state.link}
              aria-label={t("invite.title")}
              className={`${inputClass} flex-1`}
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(state.link!).then(() => setCopied(true));
              }}
              className="rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 text-sm hover:bg-surface-2"
            >
              {copied ? tCommon("copied") : tCommon("copy")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function MemberControls({
  membershipId,
  role,
  roles,
}: {
  membershipId: string;
  role: Role;
  roles: Role[];
}) {
  const t = useTranslations("team");
  const tRoles = useTranslations("roles");
  const tErrors = useTranslations("errors");
  const [roleState, roleAction] = useActionState(changeRole, {});
  const [removeState, removeAction] = useActionState(removeMember, {});
  const error = roleState.error ?? removeState.error;
  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      {role !== "owner" ? (
        <form action={roleAction} className="flex items-center gap-2">
          <input type="hidden" name="membershipId" value={membershipId} />
          <label className="sr-only" htmlFor={`role-${membershipId}`}>
            {t("changeRole")}
          </label>
          <select
            id={`role-${membershipId}`}
            name="role"
            defaultValue={role}
            className="h-8 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-2 text-sm"
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {tRoles(r)}
              </option>
            ))}
          </select>
          <SubmitButton variant="secondary" size="sm">
            {t("changeRole")}
          </SubmitButton>
        </form>
      ) : null}
      <form action={removeAction}>
        <input type="hidden" name="membershipId" value={membershipId} />
        <SubmitButton variant="danger" size="sm">
          {t("remove")}
        </SubmitButton>
      </form>
      {error ? (
        <span role="alert" className="w-full text-right text-xs text-danger-600">
          {tErrors(error)}
        </span>
      ) : null}
    </div>
  );
}

export function SectionControls({
  organizationId,
  membershipId,
  assigned,
  name,
}: {
  organizationId: string;
  membershipId: string;
  assigned: Section[];
  name: string;
}) {
  const t = useTranslations("team.sections");
  const tSections = useTranslations("sections");
  const tErrors = useTranslations("errors");
  const [state, action] = useActionState(setSections, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="membershipId" value={membershipId} />
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <legend className="sr-only">{t("legend", { name })}</legend>
        {SECTIONS.map((s) => (
          <label key={s} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              name="section"
              value={s}
              defaultChecked={assigned.includes(s)}
              className="size-4 accent-brand-600"
            />
            {tSections(s)}
          </label>
        ))}
      </fieldset>
      <SubmitButton variant="secondary" size="sm">
        {t("save")}
      </SubmitButton>
      {state.saved ? (
        <span role="status" className="text-xs text-secondary">
          {t("saved")}
        </span>
      ) : null}
      {state.error ? (
        <span role="alert" className="text-xs text-danger-600">
          {tErrors(state.error)}
        </span>
      ) : null}
    </form>
  );
}
