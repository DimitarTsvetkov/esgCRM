"use client";

import { suggestedReductionPct } from "@esg/calc";
import { Button } from "@esg/ui";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { COST_BANDS, PLAN_STATUSES, type TargetScope } from "@/lib/plan-core";
import {
  addLibraryAction,
  createAction,
  createTarget,
  updateAction,
  type PlanState,
} from "./actions";

export interface Option {
  value: string;
  label: string;
}

function useErrors(state: PlanState) {
  const tErrors = useTranslations("errors");
  const fe = state.fieldErrors ?? {};
  return {
    banner: state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null,
    field: (name: string) => (fe[name] ? tErrors(fe[name]) : undefined),
    invalid: (name: string) => (fe[name] ? true : undefined),
    value: (name: string, saved: string | null | undefined) => state.values?.[name] ?? saved ?? "",
  };
}

export function TargetForm({
  scopes,
  years,
}: {
  /** Scopes that have no active target yet. */
  scopes: TargetScope[];
  /** Years with a calculated footprint, newest first. */
  years: number[];
}) {
  const t = useTranslations("plan.target");
  const locale = useLocale();
  const [state, action] = useActionState(createTarget, {});
  const errors = useErrors(state);
  const [baseYear, setBaseYear] = useState(Number(errors.value("baseYear", String(years[0]))));
  const [targetYear, setTargetYear] = useState(
    Number(errors.value("targetYear", String(Math.max(2030, (years[0] ?? 2025) + 1)))),
  );
  const suggested = suggestedReductionPct(baseYear, targetYear);
  const [pct, setPct] = useState(errors.value("reductionPct", String(suggested)));
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  const pctText = new Intl.NumberFormat(locale === "bg" ? "bg-BG" : "en-GB", {
    maximumFractionDigits: 1,
  }).format(suggested);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {errors.banner}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("scope")} error={errors.field("scope")}>
          <select
            name="scope"
            defaultValue={errors.value("scope", scopes[0])}
            className={inputClass}
          >
            {scopes.map((s) => (
              <option key={s} value={s}>
                {t(`scopes.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("baseYear")} hint={t("baseYearHint")} error={errors.field("baseYear")}>
          <select
            name="baseYear"
            value={baseYear}
            onChange={(e) => setBaseYear(Number(e.target.value))}
            aria-invalid={errors.invalid("baseYear")}
            className={inputClass}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("targetYear")} error={errors.field("targetYear")}>
          <input
            name="targetYear"
            type="number"
            inputMode="numeric"
            min={baseYear + 1}
            max={baseYear + 30}
            required
            value={targetYear}
            onChange={(e) => setTargetYear(Number(e.target.value))}
            aria-invalid={errors.invalid("targetYear")}
            className={inputClass}
          />
        </Field>
        <Field
          label={t("reductionPct")}
          hint={t("suggestion", { pct: pctText })}
          error={errors.field("reductionPct")}
        >
          <div className="flex gap-2">
            <input
              name="reductionPct"
              inputMode="decimal"
              required
              value={pct}
              onChange={(e) => setPct(e.target.value)}
              aria-invalid={errors.invalid("reductionPct")}
              className={inputClass}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPct(String(suggested))}
              className="shrink-0"
            >
              {t("useSuggestion")}
            </Button>
          </div>
        </Field>
      </div>
      <Field label={t("note")} hint={t("noteHint")}>
        <textarea
          name="note"
          maxLength={1000}
          rows={2}
          defaultValue={errors.value("note", "")}
          className={`${inputClass} h-auto py-2`}
        />
      </Field>
      <p className="text-xs text-secondary">{t("pathHelp")}</p>
      <div>
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

export function AddLibraryButton({ actionKey, label }: { actionKey: string; label: string }) {
  const t = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState(addLibraryAction, {});
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="key" value={actionKey} />
      <SubmitButton variant="secondary" size="sm">
        {label}
      </SubmitButton>
      {state.error ? (
        <span role="alert" className="text-xs font-medium text-danger-600">
          {t(state.error)}
        </span>
      ) : null}
    </form>
  );
}

export interface ActionValues {
  id?: string;
  libraryKey?: string | null;
  title: string;
  description: string | null;
  scope: number | null;
  estKg: string | null;
  costBand: string | null;
  ownerUserId: string | null;
  dueDate: string | null;
  status: string;
}

export function ActionForm({
  values,
  members,
  libraryTitle,
}: {
  values?: ActionValues;
  members: Option[];
  /** Library actions keep the library's title; only custom actions can rename. */
  libraryTitle?: string;
}) {
  const t = useTranslations("plan.actions");
  const locale = useLocale();
  const editing = Boolean(values?.id);
  const [state, action] = useActionState(editing ? updateAction : createAction, {});
  const errors = useErrors(state);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!state.ok || !form) return;
    if (!editing) {
      form.reset();
      return;
    }
    // React resets a form after its action; put back what was just saved.
    for (const [name, value] of Object.entries(state.values ?? {})) {
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement && field.type === "hidden") continue;
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement
      ) {
        field.value = value;
      }
    }
  }, [state, editing]);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {values?.id ? <input type="hidden" name="id" value={values.id} /> : null}
      {errors.banner}
      {state.ok && editing ? <FormMessage tone="info">{t("saved")}</FormMessage> : null}
      {libraryTitle ? (
        <input type="hidden" name="title" value={values?.title ?? libraryTitle} />
      ) : (
        <Field label={t("name")} error={errors.field("title")}>
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={errors.value("title", values?.title)}
            aria-invalid={errors.invalid("title")}
            className={inputClass}
          />
        </Field>
      )}
      {libraryTitle ? null : (
        <Field label={t("description")} error={errors.field("description")}>
          <textarea
            name="description"
            maxLength={2000}
            rows={2}
            defaultValue={errors.value("description", values?.description)}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
      )}
      {libraryTitle && values?.description ? (
        <input type="hidden" name="description" value={values.description} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("status")}>
          <select
            name="status"
            defaultValue={errors.value("status", values?.status ?? "planned")}
            className={inputClass}
          >
            {PLAN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`statuses.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("owner")} error={errors.field("ownerUserId")}>
          <select
            name="ownerUserId"
            defaultValue={errors.value("ownerUserId", values?.ownerUserId)}
            className={inputClass}
          >
            <option value="">{t("noOwner")}</option>
            {members.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("dueDate")} error={errors.field("dueDate")}>
          <input
            name="dueDate"
            type="date"
            defaultValue={errors.value("dueDate", values?.dueDate)}
            aria-invalid={errors.invalid("dueDate")}
            className={inputClass}
          />
        </Field>
        <Field label={t("estimate")} hint={t("estimateHint")} error={errors.field("estKg")}>
          <input
            name="estKg"
            inputMode="decimal"
            defaultValue={errors.value("estKg", values?.estKg)}
            aria-invalid={errors.invalid("estKg")}
            className={inputClass}
          />
        </Field>
        <Field label={t("cost")}>
          <select
            name="costBand"
            defaultValue={errors.value("costBand", values?.costBand)}
            className={inputClass}
          >
            <option value="">{t("noCost")}</option>
            {COST_BANDS.map((c) => (
              <option key={c} value={c}>
                {t(`costs.${c}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("scope")}>
          <select
            name="scope"
            defaultValue={errors.value("scope", values?.scope ? String(values.scope) : "")}
            className={inputClass}
          >
            <option value="">{t("noScope")}</option>
            {[1, 2, 3].map((s) => (
              <option key={s} value={s}>
                {t("scopeN", { scope: s })}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div>
        <SubmitButton>{editing ? t("save") : t("add")}</SubmitButton>
      </div>
    </form>
  );
}
