"use client";

import { Button } from "@esg/ui";
import { getNace, NACE_ITEMS, naceLabel } from "@esg/validation/nace";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import {
  addTask,
  createAccount,
  saveContact,
  saveNote,
  updateAccount,
  type CrmState,
} from "./actions";

export interface Option {
  value: string;
  label: string;
}

export interface AccountValues {
  id?: string;
  name: string;
  eik: string | null;
  naceCode: string | null;
  sizeBand: string | null;
  city: string | null;
  website: string | null;
  stageId: string | null;
  managerId: string | null;
  tags: string[];
}

function useErrors(state: CrmState) {
  const tErrors = useTranslations("errors");
  const fe = state.fieldErrors ?? {};
  return {
    banner: state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null,
    field: (name: string) => (fe[name] ? tErrors(fe[name]) : undefined),
    invalid: (name: string) => (fe[name] ? true : undefined),
    /** The typed value after a failed save, else the saved one. */
    value: (name: string, saved: string | null | undefined) => state.values?.[name] ?? saved ?? "",
  };
}

/** Clears a form after it saved, so the next entry starts empty. */
function useResetOnSave(state: CrmState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function AccountForm({
  account,
  stages,
  members,
  editable,
}: {
  account?: AccountValues;
  stages: Option[];
  members: Option[];
  editable: boolean;
}) {
  const t = useTranslations("crm");
  const tSetup = useTranslations("setup");
  const locale = useLocale() as "bg" | "en";
  const [state, action] = useActionState(account?.id ? updateAccount : createAccount, {});
  const errors = useErrors(state);
  const [nace, setNace] = useState(account?.naceCode ?? "");
  const options = useMemo(() => NACE_ITEMS.filter((i) => i.level === 4 || i.level === 2), []);
  const selected = getNace(nace.split(" ")[0] ?? "");
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {account?.id ? <input type="hidden" name="id" value={account.id} /> : null}
      {errors.banner}
      {state.ok ? <FormMessage tone="info">{t("saved")}</FormMessage> : null}
      <fieldset disabled={!editable} className="flex flex-col gap-5">
        <Field label={t("fields.name")} error={errors.field("name")}>
          <input
            name="name"
            required
            maxLength={200}
            defaultValue={errors.value("name", account?.name)}
            aria-invalid={errors.invalid("name")}
            className={inputClass}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.eik")} hint={t("fields.eikHint")} error={errors.field("eik")}>
            <input
              name="eik"
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
              defaultValue={errors.value("eik", account?.eik)}
              aria-invalid={errors.invalid("eik")}
              className={inputClass}
            />
          </Field>
          <Field label={t("fields.city")}>
            <input
              name="city"
              maxLength={100}
              defaultValue={errors.value("city", account?.city)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field
          label={t("fields.nace")}
          hint={
            selected ? `${selected.code} · ${naceLabel(selected, locale)}` : t("fields.naceHint")
          }
          error={errors.field("naceCode")}
        >
          <input
            name="naceCode"
            list="crm-nace-options"
            autoComplete="off"
            value={nace}
            onChange={(e) => setNace(e.target.value)}
            aria-invalid={errors.invalid("naceCode")}
            className={inputClass}
          />
        </Field>
        <datalist id="crm-nace-options">
          {options.map((i) => (
            <option key={i.code} value={i.code}>
              {naceLabel(i, locale)}
            </option>
          ))}
        </datalist>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.sizeBand")}>
            <select
              name="sizeBand"
              defaultValue={errors.value("sizeBand", account?.sizeBand)}
              className={inputClass}
            >
              <option value="">{t("fields.notSet")}</option>
              {(["micro", "small", "medium", "large"] as const).map((b) => (
                <option key={b} value={b}>
                  {tSetup(`company.sizeBands.${b}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("fields.website")} error={errors.field("website")}>
            <input
              name="website"
              inputMode="url"
              maxLength={200}
              defaultValue={errors.value("website", account?.website)}
              aria-invalid={errors.invalid("website")}
              className={inputClass}
            />
          </Field>
          <Field label={t("fields.stage")}>
            <select
              name="stageId"
              defaultValue={errors.value("stageId", account?.stageId)}
              className={inputClass}
            >
              <option value="">{t("fields.noStage")}</option>
              {stages.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("fields.manager")}>
            <select
              name="managerId"
              defaultValue={errors.value("managerId", account?.managerId)}
              className={inputClass}
            >
              <option value="">{t("fields.nobody")}</option>
              {members.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t("fields.tags")} hint={t("fields.tagsHint")}>
          <input
            name="tags"
            maxLength={900}
            defaultValue={errors.value("tags", account?.tags.join(", "))}
            className={inputClass}
          />
        </Field>
      </fieldset>
      {editable ? (
        <div className="flex justify-end">
          <SubmitButton>{account?.id ? t("save") : t("create")}</SubmitButton>
        </div>
      ) : null}
    </form>
  );
}

export function ContactForm({
  accountId,
  contact,
}: {
  accountId: string;
  contact?: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    role: string | null;
    locale: "bg" | "en";
  };
}) {
  const t = useTranslations("crm.contacts");
  const locale = useLocale();
  const [state, action] = useActionState(saveContact, {});
  const errors = useErrors(state);
  const ref = useResetOnSave(contact ? {} : state);
  const suffix = contact?.id ?? "new";
  return (
    <form ref={ref} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="accountId" value={accountId} />
      {contact ? <input type="hidden" name="id" value={contact.id} /> : null}
      {errors.banner}
      {state.ok && contact ? <FormMessage tone="info">{t("saved")}</FormMessage> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fullName")} error={errors.field("fullName")}>
          <input
            name="fullName"
            required
            maxLength={200}
            defaultValue={errors.value("fullName", contact?.fullName)}
            aria-invalid={errors.invalid("fullName")}
            className={inputClass}
            id={`contact-name-${suffix}`}
          />
        </Field>
        <Field label={t("role")} hint={t("roleHint")}>
          <input
            name="role"
            maxLength={100}
            defaultValue={errors.value("role", contact?.role)}
            className={inputClass}
          />
        </Field>
        <Field label={t("email")} error={errors.field("email")}>
          <input
            name="email"
            type="email"
            maxLength={254}
            defaultValue={errors.value("email", contact?.email)}
            aria-invalid={errors.invalid("email")}
            className={inputClass}
          />
        </Field>
        <Field label={t("phone")} error={errors.field("phone")}>
          <input
            name="phone"
            type="tel"
            maxLength={20}
            defaultValue={errors.value("phone", contact?.phone)}
            aria-invalid={errors.invalid("phone")}
            className={inputClass}
          />
        </Field>
        <Field label={t("language")}>
          <select
            name="contactLocale"
            defaultValue={errors.value("contactLocale", contact?.locale ?? "bg")}
            className={inputClass}
          >
            <option value="bg">{t("languages.bg")}</option>
            <option value="en">{t("languages.en")}</option>
          </select>
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{contact ? t("save") : t("add")}</SubmitButton>
      </div>
    </form>
  );
}

export function TaskForm({
  accountId,
  contacts,
  members,
  defaultAssignee,
}: {
  accountId: string;
  contacts: Option[];
  members: Option[];
  defaultAssignee: string;
}) {
  const t = useTranslations("crm.tasks");
  const locale = useLocale();
  const [state, action] = useActionState(addTask, {});
  const errors = useErrors(state);
  const ref = useResetOnSave(state);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="accountId" value={accountId} />
      {errors.banner}
      <Field label={t("title")} error={errors.field("title")}>
        <input
          name="title"
          required
          maxLength={300}
          defaultValue={errors.value("title", "")}
          aria-invalid={errors.invalid("title")}
          className={inputClass}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("due")} error={errors.field("dueDate")}>
          <input
            name="dueDate"
            type="date"
            defaultValue={errors.value("dueDate", "")}
            className={inputClass}
          />
        </Field>
        <Field label={t("assignee")}>
          <select
            name="assigneeId"
            defaultValue={errors.value("assigneeId", defaultAssignee)}
            className={inputClass}
          >
            <option value="">{t("nobody")}</option>
            {members.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("about")}>
          <select
            name="contactId"
            defaultValue={errors.value("contactId", "")}
            className={inputClass}
          >
            <option value="">{t("aboutCompany")}</option>
            {contacts.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm">{t("add")}</SubmitButton>
      </div>
    </form>
  );
}

export function NoteForm({
  accountId,
  note,
  onDone,
}: {
  accountId: string;
  note?: { id: string; body: string };
  onDone?: () => void;
}) {
  const t = useTranslations("crm.notes");
  const locale = useLocale();
  const [state, action] = useActionState(saveNote, {});
  const errors = useErrors(state);
  const ref = useResetOnSave(state);
  useEffect(() => {
    if (state.ok) onDone?.();
  }, [state, onDone]);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="accountId" value={accountId} />
      {note ? <input type="hidden" name="id" value={note.id} /> : null}
      {errors.banner}
      <Field label={note ? t("edit") : t("new")} error={errors.field("body")}>
        <textarea
          name="body"
          required
          rows={note ? 4 : 3}
          maxLength={10000}
          defaultValue={errors.value("body", note?.body)}
          aria-invalid={errors.invalid("body")}
          className={`${inputClass} h-auto py-2`}
        />
      </Field>
      <div className="flex justify-end gap-2">
        {onDone ? (
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            {t("cancel")}
          </Button>
        ) : null}
        <SubmitButton size="sm">{note ? t("save") : t("add")}</SubmitButton>
      </div>
    </form>
  );
}

/** A note with its own Edit toggle (only the author sees Edit). */
export function NoteEditor({
  accountId,
  note,
}: {
  accountId: string;
  note: { id: string; body: string };
}) {
  const t = useTranslations("crm.notes");
  const [editing, setEditing] = useState(false);
  if (editing)
    return <NoteForm accountId={accountId} note={note} onDone={() => setEditing(false)} />;
  return (
    <div className="flex flex-col gap-2">
      <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
          {t("editButton")}
        </Button>
      </div>
    </div>
  );
}
