"use client";

import type { AnswerStatus, AnswerValue, Column, Datapoint, TableRow } from "@esg/catalogue";
import { Button, StatusBadge, type Status } from "@esg/ui";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { inputClass } from "@/components/form";
import { markAnswer, saveAnswer } from "../actions";

type Locale = "bg" | "en";
type Save = "idle" | "saving" | "saved" | "error";

const cellClass =
  "h-9 w-full min-w-24 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-2 text-sm disabled:opacity-60";

/** Decimal strings are stored with a dot; Bulgarian users see and type a comma. */
const show = (value: string, locale: Locale, numeric: boolean) =>
  numeric && locale === "bg" ? value.replace(".", ",") : value;

const isNumeric = (type: string) => type === "number" || type === "integer" || type === "percent";

function optionLabel(dp: Datapoint, key: string, locale: Locale) {
  const l = dp.option_labels?.[key];
  return l ? (locale === "bg" ? l.bg : l.en) : key;
}

function emptyRows(dp: Datapoint): TableRow[] {
  return dp.rows ? dp.rows.map((r) => ({ _row: r.key })) : [];
}

/** One question: input, status, suggestion, and the "cannot answer" options. */
export function DatapointField({
  dp,
  year,
  locale,
  initial,
  suggestion,
  editable,
  requirement,
}: {
  dp: Datapoint;
  year: number;
  locale: Locale;
  initial: { status: AnswerStatus; value: AnswerValue | null; reason: string | null } | null;
  suggestion: AnswerValue | null;
  editable: boolean;
  requirement: "required" | "optional" | "smallVoluntary";
}) {
  const t = useTranslations("questionnaire");
  const tErrors = useTranslations("errors");
  const [status, setStatus] = useState<AnswerStatus | null>(initial?.status ?? null);
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [scalar, setScalar] = useState(
    typeof initial?.value === "string" ? show(initial.value, locale, isNumeric(dp.type)) : "",
  );
  const [rows, setRows] = useState<TableRow[]>(
    Array.isArray(initial?.value) ? mergeFixed(dp, initial.value) : emptyRows(dp),
  );
  const [saved, setSaved] = useState<string>(JSON.stringify(initial?.value ?? null));
  const [save, setSave] = useState<Save>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const label = locale === "bg" ? dp.label_bg : dp.label_en;
  const help = locale === "bg" ? dp.help_bg : dp.help_en;
  const id = `dp-${dp.code.replace(".", "-")}`;

  function submit(value: unknown) {
    const key = JSON.stringify(value ?? null);
    if (key === saved && status !== "not_applicable" && status !== "omitted") return;
    setSave("saving");
    startTransition(async () => {
      const r = await saveAnswer({ year, code: dp.code, value });
      if (r.ok) {
        setStatus(r.status);
        setSaved(JSON.stringify(r.value ?? null));
        setReason("");
        setError(null);
        setSave("saved");
      } else {
        setError(r.error);
        setSave("error");
      }
    });
  }

  function mark(next: "not_applicable" | "omitted", why: string) {
    setSave("saving");
    startTransition(async () => {
      const r = await markAnswer({ year, code: dp.code, status: next, reason: why });
      if (r.ok) {
        setStatus(r.status);
        setScalar("");
        setRows(emptyRows(dp));
        setSaved("null");
        setReason(why.trim());
        setError(null);
        setSave("saved");
      } else {
        setError(r.error);
        setSave("error");
      }
    });
  }

  function useSuggestion() {
    if (suggestion == null) return;
    if (typeof suggestion === "string") {
      setScalar(show(suggestion, locale, isNumeric(dp.type)));
      submit(suggestion);
    } else {
      const merged = mergeFixed(dp, suggestion);
      setRows(merged);
      submit(merged);
    }
  }

  const closed = status === "not_applicable" || status === "omitted";
  const disabled = !editable || pending;
  const showSuggestion =
    editable && suggestion != null && JSON.stringify(suggestion) !== saved && !closed;

  return (
    <div className="flex flex-col gap-3" aria-busy={pending} data-datapoint={dp.code}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor={dp.type === "table" ? undefined : id}
            id={`${id}-label`}
            className="font-medium"
          >
            {label}
            {dp.unit && dp.type !== "table" ? (
              <span className="font-normal text-secondary"> ({dp.unit})</span>
            ) : null}
          </label>
          <span className="text-xs text-secondary">
            {dp.code} · {t("para", { para: dp.para })} · {t(`requirement.${requirement}`)}
          </span>
        </div>
        <StateBadge status={status} />
      </div>
      {help ? (
        <p id={`${id}-help`} className="text-sm text-secondary">
          {help}
        </p>
      ) : null}

      {closed ? (
        <div className="rounded-[var(--radius-input)] border border-border bg-surface-2 p-3 text-sm">
          <p>
            <span className="font-medium">
              {status === "omitted" ? t("closed.omitted") : t("closed.notApplicable")}:
            </span>{" "}
            {reason}
          </p>
          {editable ? (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              disabled={disabled}
              onClick={() => submit(null)}
            >
              {t("closed.answerInstead")}
            </Button>
          ) : null}
        </div>
      ) : dp.type === "table" ? (
        <TableInput
          dp={dp}
          locale={locale}
          rows={rows}
          disabled={disabled}
          labelledBy={`${id}-label`}
          onChange={setRows}
          onCommit={(next) => submit(next)}
        />
      ) : (
        <ScalarInput
          dp={dp}
          id={id}
          locale={locale}
          value={scalar}
          disabled={disabled}
          describedBy={help ? `${id}-help` : undefined}
          onChange={setScalar}
          onCommit={(v) => submit(v)}
        />
      )}

      {showSuggestion ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-input)] border border-brand-600/30 bg-brand-50 p-3 text-sm">
          <span>
            <span className="font-medium">{t(`suggestion.${dp.source}`)}:</span>{" "}
            {describe(dp, suggestion, locale)}
          </span>
          <Button variant="secondary" size="sm" disabled={disabled} onClick={useSuggestion}>
            {t("suggestion.use")}
          </Button>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="min-h-4 text-xs text-secondary">
        {save === "saving" ? t("save.saving") : save === "saved" ? t("save.saved") : null}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger-600">
          {error.startsWith("questionnaire.")
            ? t(error.slice("questionnaire.".length))
            : tErrors(error)}
        </p>
      ) : null}

      {editable && !closed ? (
        <CannotAnswer conditional={dp.conditional === true} disabled={disabled} onMark={mark} />
      ) : null}
    </div>
  );
}

function mergeFixed(dp: Datapoint, value: TableRow[]): TableRow[] {
  if (!dp.rows) return value.map((r) => ({ ...r }));
  return dp.rows.map((r) => ({ ...(value.find((v) => v._row === r.key) ?? {}), _row: r.key }));
}

function describe(dp: Datapoint, value: AnswerValue, locale: Locale): string {
  if (typeof value === "string") {
    const shown =
      dp.type === "select"
        ? optionLabel(dp, value, locale)
        : show(value, locale, isNumeric(dp.type));
    return dp.unit ? `${shown} ${dp.unit}` : shown;
  }
  return value
    .map((row) => {
      const name = row._row
        ? (dp.rows?.find((r) => r.key === row._row)?.[locale] ?? String(row._row))
        : null;
      const cells = (dp.columns ?? [])
        .filter((c) => row[c.key] !== undefined && row[c.key] !== "")
        .map((c) => {
          const v = String(row[c.key]);
          const text = c.type === "number" ? show(v, locale, true) : v;
          return `${c[locale]} ${text}${c.unit ? ` ${c.unit}` : ""}`;
        })
        .join(", ");
      return name ? `${name}: ${cells}` : cells;
    })
    .join("; ");
}

function StateBadge({ status }: { status: AnswerStatus | null }) {
  const t = useTranslations("questionnaire.state");
  const map: Record<AnswerStatus | "empty", Status> = {
    complete: "good",
    draft: "warning",
    not_applicable: "neutral",
    omitted: "neutral",
    empty: "neutral",
  };
  const key = status ?? "empty";
  return <StatusBadge status={map[key]}>{t(key)}</StatusBadge>;
}

function ScalarInput({
  dp,
  id,
  locale,
  value,
  disabled,
  describedBy,
  onChange,
  onCommit,
}: {
  dp: Datapoint;
  id: string;
  locale: Locale;
  value: string;
  disabled: boolean;
  describedBy: string | undefined;
  onChange: (v: string) => void;
  onCommit: (v: string) => void;
}) {
  const t = useTranslations("questionnaire");
  if (dp.type === "yesno") {
    return (
      <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex gap-4 text-sm">
        {(["yes", "no"] as const).map((v) => (
          <label key={v} className="flex items-center gap-1.5">
            <input
              type="radio"
              name={id}
              value={v}
              checked={value === v}
              disabled={disabled}
              className="size-4 accent-brand-600"
              onChange={() => {
                onChange(v);
                onCommit(v);
              }}
            />
            {t(`yesno.${v}`)}
          </label>
        ))}
      </div>
    );
  }
  if (dp.type === "select") {
    return (
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={describedBy}
        className={`${inputClass} max-w-md`}
        onChange={(e) => {
          onChange(e.target.value);
          onCommit(e.target.value);
        }}
      >
        <option value="">{t("choose")}</option>
        {(dp.options ?? []).map((o) => (
          <option key={o} value={o}>
            {optionLabel(dp, o, locale)}
          </option>
        ))}
      </select>
    );
  }
  if (dp.type === "longtext") {
    return (
      <textarea
        id={id}
        value={value}
        rows={4}
        disabled={disabled}
        aria-describedby={describedBy}
        className="w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-1 p-3 text-sm"
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onCommit(e.target.value)}
      />
    );
  }
  const numeric = isNumeric(dp.type);
  return (
    <div className="flex max-w-md items-center gap-2">
      <input
        id={id}
        type={dp.type === "url" ? "url" : "text"}
        inputMode={numeric ? (dp.type === "integer" ? "numeric" : "decimal") : undefined}
        value={value}
        disabled={disabled}
        aria-describedby={describedBy}
        className={inputClass}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onCommit(e.target.value)}
      />
      {dp.type === "percent" ? <span className="text-sm text-secondary">%</span> : null}
    </div>
  );
}

function TableInput({
  dp,
  locale,
  rows,
  disabled,
  labelledBy,
  onChange,
  onCommit,
}: {
  dp: Datapoint;
  locale: Locale;
  rows: TableRow[];
  disabled: boolean;
  labelledBy: string;
  onChange: (rows: TableRow[]) => void;
  onCommit: (rows: TableRow[]) => void;
}) {
  const t = useTranslations("questionnaire.table");
  const columns = dp.columns ?? [];
  const fixed = Boolean(dp.rows);
  const set = (i: number, column: Column, cell: string | boolean, commit: boolean) => {
    const next = rows.map((r, j) => (j === i ? { ...r, [column.key]: cell } : r));
    onChange(next);
    if (commit) onCommit(next);
  };
  const rowName = (row: TableRow, i: number) =>
    fixed ? (dp.rows!.find((r) => r.key === row._row)?.[locale] ?? "") : t("row", { n: i + 1 });

  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-x-auto">
        <table aria-labelledby={labelledBy} className="w-full text-left text-sm">
          <thead className="text-xs text-secondary">
            <tr>
              {fixed ? (
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  <span className="sr-only">{t("rowHeader")}</span>
                </th>
              ) : null}
              {columns.map((c) => (
                <th key={c.key} scope="col" className="py-1.5 pr-3 font-medium">
                  {c[locale]}
                  {c.unit ? ` (${c.unit})` : ""}
                  {c.required ? <span aria-hidden="true"> *</span> : null}
                </th>
              ))}
              {!fixed ? (
                <th scope="col" className="py-1.5 font-medium">
                  <span className="sr-only">{t("actions")}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={fixed ? String(row._row) : i} className="border-t border-border">
                {fixed ? (
                  <th scope="row" className="py-1.5 pr-3 font-medium">
                    {rowName(row, i)}
                  </th>
                ) : null}
                {columns.map((c) => {
                  const aria = `${rowName(row, i)}, ${c[locale]}`;
                  const v = row[c.key];
                  if (c.type === "bool") {
                    return (
                      <td key={c.key} className="py-1.5 pr-3">
                        <input
                          type="checkbox"
                          aria-label={aria}
                          checked={v === true}
                          disabled={disabled}
                          className="size-4 accent-brand-600"
                          onChange={(e) => set(i, c, e.target.checked, true)}
                        />
                      </td>
                    );
                  }
                  if (c.type === "select") {
                    return (
                      <td key={c.key} className="py-1.5 pr-3">
                        <select
                          aria-label={aria}
                          value={typeof v === "string" ? v : ""}
                          disabled={disabled}
                          className={cellClass}
                          onChange={(e) => set(i, c, e.target.value, true)}
                        >
                          <option value="">–</option>
                          {(c.options ?? []).map((o) => (
                            <option key={o} value={o}>
                              {optionLabel(dp, o, locale)}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  }
                  return (
                    <td key={c.key} className="py-1.5 pr-3">
                      <input
                        type="text"
                        inputMode={c.type === "number" ? "decimal" : undefined}
                        aria-label={aria}
                        value={typeof v === "string" ? show(v, locale, c.type === "number") : ""}
                        disabled={disabled}
                        className={cellClass}
                        onChange={(e) => set(i, c, e.target.value, false)}
                        onBlur={() => onCommit(rows)}
                      />
                    </td>
                  );
                })}
                {!fixed ? (
                  <td className="py-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      aria-label={t("remove", { n: i + 1 })}
                      onClick={() => {
                        const next = rows.filter((_, j) => j !== i);
                        onChange(next);
                        onCommit(next);
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!fixed ? (
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => onChange([...rows, {}])}
          >
            <Plus aria-hidden="true" className="size-4" />
            {t("add")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function CannotAnswer({
  conditional,
  disabled,
  onMark,
}: {
  conditional: boolean;
  disabled: boolean;
  onMark: (status: "not_applicable" | "omitted", reason: string) => void;
}) {
  const t = useTranslations("questionnaire.cannot");
  const [choice, setChoice] = useState<"not_applicable" | "omitted">(
    conditional ? "not_applicable" : "omitted",
  );
  const [why, setWhy] = useState("");
  const name = useId();
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-secondary hover:text-primary">{t("summary")}</summary>
      <div className="mt-2 flex flex-col gap-2 rounded-[var(--radius-input)] border border-border p-3">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="sr-only">{t("summary")}</legend>
          {conditional ? (
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name={name}
                checked={choice === "not_applicable"}
                onChange={() => setChoice("not_applicable")}
                className="size-4 accent-brand-600"
              />
              {t("notApplicable")}
            </label>
          ) : null}
          <label className="flex items-start gap-1.5">
            <input
              type="radio"
              name={name}
              checked={choice === "omitted"}
              onChange={() => setChoice("omitted")}
              className="mt-0.5 size-4 accent-brand-600"
            />
            <span>
              {t("omitted")}
              <span className="block text-xs text-secondary">{t("omittedHelp")}</span>
            </span>
          </label>
        </fieldset>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("reason")}</span>
          <textarea
            value={why}
            rows={2}
            maxLength={1000}
            onChange={(e) => setWhy(e.target.value)}
            className="w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-1 p-2 text-sm"
          />
        </label>
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled || !why.trim()}
            onClick={() => onMark(choice, why)}
          >
            {t("save")}
          </Button>
        </div>
      </div>
    </details>
  );
}
