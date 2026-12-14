"use client";

import type { Locale } from "@esg/i18n";
import {
  applyTemplate,
  DATE_FORMATS,
  type AmountMode,
  type ColumnMap,
  type TableTemplate,
} from "@esg/ingest";
import { Button, Card, CardBody } from "@esg/ui";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useMemo, useState, useTransition } from "react";
import { Amount, BookingDate, tableClass, tdClass, thClass } from "@/components/amount";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { analyzeUpload, confirmImport, type AnalyzeState } from "./actions";

/** Column letters as in Excel: 0 → A, 26 → AA. */
function letter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Upload → check the columns → import. Remounted (by key) to start over with another file. */
export function Uploader() {
  const [round, setRound] = useState(0);
  return <UploadFlow key={round} onRestart={() => setRound((r) => r + 1)} />;
}

function UploadFlow({ onRestart }: { onRestart: () => void }) {
  const t = useTranslations("imports");
  const tErrors = useTranslations("errors");
  const locale = useLocale() as Locale;
  const [file, setFile] = useState<File | null>(null);
  const [state, analyze] = useActionState(analyzeUpload, { status: "idle" } as AnalyzeState);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, startImport] = useTransition();

  const message = (key: string) =>
    key.startsWith("problems.")
      ? t(`problems.${key.slice("problems.".length)}` as "problems.empty")
      : tErrors(key as "generic");

  const submit = (template: TableTemplate | null, saveTemplate: boolean) => {
    if (!file) return;
    const data = new FormData();
    data.set("locale", locale);
    data.set("file", file);
    if (template) data.set("template", JSON.stringify(template));
    if (saveTemplate) data.set("saveTemplate", "on");
    setImportError(null);
    startImport(async () => {
      const result = await confirmImport(data);
      if (result?.error) setImportError(result.error);
    });
  };

  if (state.status === "idle" || state.status === "error") {
    return (
      <Card>
        <CardBody>
          <form action={analyze} className="flex flex-col gap-4">
            <h2 className="text-base font-semibold">{t("upload.title")}</h2>
            <input type="hidden" name="locale" value={locale} />
            {state.status === "error" ? (
              <FormMessage tone="error">{message(state.error)}</FormMessage>
            ) : null}
            <Field label={t("upload.file")} hint={t("upload.fileHint")}>
              <input
                type="file"
                name="file"
                required
                accept=".csv,.txt,.xlsx,.xml,text/csv,text/xml,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-primary file:mr-3 file:h-10 file:rounded-[var(--radius-input)] file:border file:border-border-strong file:bg-surface-1 file:px-4 file:text-sm file:font-medium file:text-primary hover:file:bg-surface-2"
              />
            </Field>
            <p className="text-sm text-secondary">{t("upload.privacy")}</p>
            <div>
              <SubmitButton>{t("upload.read")}</SubmitButton>
            </div>
          </form>
        </CardBody>
      </Card>
    );
  }

  const footer = (onImport: () => void, extra?: React.ReactNode) => (
    <div className="flex flex-col gap-3 border-t border-border pt-5">
      {importError ? <FormMessage tone="error">{message(importError)}</FormMessage> : null}
      {extra}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onRestart} disabled={importing}>
          {t("mapper.cancel")}
        </Button>
        <Button type="button" onClick={onImport} loading={importing}>
          {t("mapper.import")}
        </Button>
      </div>
    </div>
  );

  if (state.status === "camt053") {
    return (
      <Card>
        <CardBody className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold">{t("camt.title")}</h2>
            <p className="text-sm text-secondary">{state.fileName}</p>
          </div>
          <p>
            {t("camt.summary", {
              count: state.count,
              account: state.account ?? t("camt.noAccount"),
            })}
          </p>
          <PreviewTable locale={locale} rows={state.preview} caption={t("mapper.preview")} />
          {footer(() => submit(null, false))}
        </CardBody>
      </Card>
    );
  }

  return <Mapper state={state} locale={locale} footer={footer} onImport={submit} />;
}

type ColumnField =
  | "date"
  | "amount"
  | "debit"
  | "credit"
  | "indicator"
  | "currency"
  | "counterparty"
  | "counterpartyIban"
  | "reference";

function Mapper({
  state,
  locale,
  footer,
  onImport,
}: {
  state: Extract<AnalyzeState, { status: "table" }>;
  locale: Locale;
  footer: (onImport: () => void, extra?: React.ReactNode) => React.ReactNode;
  onImport: (template: TableTemplate, save: boolean) => void;
}) {
  const t = useTranslations("imports");
  const [template, setTemplate] = useState<TableTemplate>(state.template);
  const [save, setSave] = useState(true);
  const header = state.rows[template.headerRow] ?? [];
  const width = Math.max(...state.rows.map((r) => r.length), 1);
  const columns = Array.from({ length: width }, (_, i) => ({
    index: i,
    label: t("mapper.column", { letter: letter(i), name: (header[i] ?? "").trim() || "—" }),
  }));
  const preview = useMemo(
    () => applyTemplate(state.rows, template, { accountRef: state.account }),
    [state.rows, state.account, template],
  );
  const map = template.columnMap;
  const setMap = (patch: { [K in keyof ColumnMap]?: ColumnMap[K] | undefined }) =>
    setTemplate((tpl) => {
      const next = { ...tpl.columnMap, ...patch } as Record<string, unknown>;
      for (const [k, v] of Object.entries(next)) if (v === undefined) delete next[k];
      return { ...tpl, columnMap: next as unknown as ColumnMap };
    });

  // A plain render function (not a component) so the selects keep focus between renders.
  const columnSelect = (label: string, field: ColumnField, optional = true) => (
    <Field key={field} label={label}>
      <select
        value={map[field] ?? ""}
        onChange={(e) =>
          setMap({ [field]: e.target.value === "" ? undefined : Number(e.target.value) })
        }
        className={inputClass}
      >
        {optional ? <option value="">{t("mapper.none")}</option> : null}
        {columns.map((c) => (
          <option key={c.index} value={c.index}>
            {c.label}
          </option>
        ))}
      </select>
    </Field>
  );

  const headerOptions = state.rows.slice(0, 30).map((row, i) => ({
    index: i,
    text:
      row
        .filter((c) => c.trim() !== "")
        .join(" · ")
        .slice(0, 60) || "—",
  }));

  return (
    <Card>
      <CardBody className="flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold">{t("mapper.title")}</h2>
          <p className="text-sm text-secondary">{state.fileName}</p>
        </div>
        <FormMessage tone="info">
          {state.fromSaved ? t("mapper.savedTemplate") : t("mapper.intro")}
        </FormMessage>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("mapper.headerRow")}>
            <select
              value={template.headerRow}
              onChange={(e) =>
                setTemplate((tpl) => ({ ...tpl, headerRow: Number(e.target.value) }))
              }
              className={inputClass}
            >
              {headerOptions.map((o) => (
                <option key={o.index} value={o.index}>
                  {t("mapper.headerRowOption", { number: o.index + 1, text: o.text })}
                </option>
              ))}
            </select>
          </Field>
          {columnSelect(t("mapper.date"), "date", false)}
          <Field label={t("mapper.dateFormat")}>
            <select
              value={template.dateFormat}
              onChange={(e) =>
                setTemplate((tpl) => ({
                  ...tpl,
                  dateFormat: e.target.value as TableTemplate["dateFormat"],
                }))
              }
              className={inputClass}
            >
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("mapper.decimalSep")}>
            <select
              value={template.decimalSep}
              onChange={(e) =>
                setTemplate((tpl) => ({ ...tpl, decimalSep: e.target.value as "," | "." }))
              }
              className={inputClass}
            >
              <option value=",">{t("mapper.decimalSeps.comma")}</option>
              <option value=".">{t("mapper.decimalSeps.dot")}</option>
            </select>
          </Field>
          <Field label={t("mapper.amountMode")}>
            <select
              value={map.amountMode}
              onChange={(e) => setMap({ amountMode: e.target.value as AmountMode })}
              className={inputClass}
            >
              {(["signed", "split", "indicator"] as const).map((m) => (
                <option key={m} value={m}>
                  {t(`mapper.amountModes.${m}`)}
                </option>
              ))}
            </select>
          </Field>
          {map.amountMode === "split" ? (
            <>
              {columnSelect(t("mapper.debit"), "debit", false)}
              {columnSelect(t("mapper.credit"), "credit", false)}
            </>
          ) : (
            columnSelect(t("mapper.amount"), "amount", false)
          )}
          {map.amountMode === "indicator"
            ? columnSelect(t("mapper.indicator"), "indicator", false)
            : null}
          {columnSelect(t("mapper.currency"), "currency")}
          {map.currency === undefined ? (
            <Field label={t("mapper.defaultCurrency")}>
              <select
                value={template.defaultCurrency}
                onChange={(e) =>
                  setTemplate((tpl) => ({ ...tpl, defaultCurrency: e.target.value }))
                }
                className={inputClass}
              >
                {["EUR", "BGN", "USD", "GBP"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {columnSelect(t("mapper.counterparty"), "counterparty")}
          {columnSelect(t("mapper.counterpartyIban"), "counterpartyIban")}
          {columnSelect(t("mapper.reference"), "reference")}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t("mapper.description")}</legend>
          <p className="text-sm text-secondary">{t("mapper.descriptionHint")}</p>
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {columns.map((c) => (
              <label key={c.index} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-brand-600)]"
                  checked={map.description?.includes(c.index) ?? false}
                  onChange={(e) => {
                    const current = map.description ?? [];
                    const next = e.target.checked
                      ? [...current, c.index].sort((a, b) => a - b)
                      : current.filter((i) => i !== c.index);
                    setMap({ description: next.length > 0 ? next : undefined });
                  }}
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-2">
          <p className="text-sm" role="status">
            {t("mapper.previewSummary", {
              ok: preview.transactions.length,
              errors: preview.errors.length,
            })}
          </p>
          {preview.transactions.length === 0 ? (
            <FormMessage tone="error">{t("problems.noRows")}</FormMessage>
          ) : (
            <PreviewTable
              locale={locale}
              rows={preview.transactions.slice(0, 10)}
              caption={t("mapper.preview")}
            />
          )}
        </div>
        {footer(
          () => onImport(template, save),
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-brand-600)]"
              checked={save}
              onChange={(e) => setSave(e.target.checked)}
            />
            {t("mapper.saveTemplate")}
          </label>,
        )}
      </CardBody>
    </Card>
  );
}

function PreviewTable({
  rows,
  locale,
  caption,
}: {
  rows: {
    bookedAt: string;
    amount: string;
    currency: string;
    direction: "in" | "out";
    counterpartyName: string | null;
    description: string | null;
  }[];
  locale: Locale;
  caption: string;
}) {
  const t = useTranslations("imports.table");
  return (
    <div
      className="overflow-x-auto rounded-[var(--radius-input)] border border-border"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className={tableClass}>
        <caption className="px-3 py-2 text-left text-sm font-medium">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={thClass}>
              {t("date")}
            </th>
            <th scope="col" className={`${thClass} text-right`}>
              {t("amount")}
            </th>
            <th scope="col" className={thClass}>
              {t("counterparty")}
            </th>
            <th scope="col" className={thClass}>
              {t("description")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className={tdClass}>
                <BookingDate value={r.bookedAt} locale={locale} />
              </td>
              <td className={`${tdClass} text-right`}>
                <Amount
                  value={r.amount}
                  currency={r.currency}
                  direction={r.direction}
                  locale={locale}
                />
              </td>
              <td className={tdClass}>{r.counterpartyName ?? "—"}</td>
              <td className={tdClass}>{r.description ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
