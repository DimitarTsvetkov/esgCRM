"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { saveQuantity, type QuantityState } from "./actions";

export interface TypeOption {
  key: string;
  name: string;
  group: "vehicles" | "heating" | "electricity";
  units: string[];
}

export interface QuantityInitial {
  id: string | null;
  activityType: string;
  quantity: string;
  unit: string;
  periodFrom: string;
  periodTo: string;
  siteId: string | null;
  vehicleId: string | null;
  transactionId: string | null;
  note: string | null;
}

const GROUPS = ["vehicles", "heating", "electricity"] as const;

/** Add or correct one quantity. The unit list follows the chosen fuel or energy. */
export function QuantityForm({
  types,
  sites,
  vehicles,
  initial,
  payment,
}: {
  types: TypeOption[];
  sites: { id: string; name: string }[];
  vehicles: { id: string; name: string }[];
  initial: QuantityInitial;
  /** Description of the linked payment, when the quantity belongs to one. */
  payment: string | null;
}) {
  const t = useTranslations("quantities");
  const locale = useLocale();
  const [state, action] = useActionState(saveQuantity, {} as QuantityState);
  const [type, setType] = useState(initial.activityType);
  const units = types.find((x) => x.key === type)?.units ?? [];
  const [unit, setUnit] = useState(initial.unit);
  const shownUnit = units.includes(unit) ? unit : (units[0] ?? "");
  const errors = state.errors ?? {};
  const err = (name: keyof typeof errors) =>
    errors[name] ? t(`errors.${errors[name] as "generic"}`) : undefined;

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {initial.transactionId ? (
        <input type="hidden" name="transactionId" value={initial.transactionId} />
      ) : null}
      {errors.form || errors.transactionId ? (
        <div className="sm:col-span-2">
          <FormMessage tone="error">{err("form") ?? err("transactionId")}</FormMessage>
        </div>
      ) : null}
      {payment ? (
        <p className="text-sm text-secondary sm:col-span-2">{t("form.forPayment", { payment })}</p>
      ) : null}
      <Field label={t("form.type")} error={err("activityType")}>
        <select
          name="activityType"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className={inputClass}
        >
          {GROUPS.map((g) => (
            <optgroup key={g} label={t(`groups.${g}`)}>
              {types
                .filter((x) => x.group === g)
                .map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Field label={t("form.quantity")} hint={t("form.quantityHint")} error={err("quantity")}>
          <input
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={initial.quantity}
            aria-invalid={errors.quantity ? true : undefined}
            className={inputClass}
          />
        </Field>
        <Field label={t("form.unit")} error={err("unit")}>
          <select
            name="unit"
            value={shownUnit}
            onChange={(e) => setUnit(e.target.value)}
            className={inputClass}
          >
            {units.map((u) => (
              <option key={u} value={u}>
                {t(`units.${u as "l"}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t("form.periodFrom")} error={err("periodFrom")}>
        <input
          type="date"
          name="periodFrom"
          required
          defaultValue={initial.periodFrom}
          aria-invalid={errors.periodFrom ? true : undefined}
          className={inputClass}
        />
      </Field>
      <Field label={t("form.periodTo")} hint={t("form.periodHint")} error={err("periodTo")}>
        <input
          type="date"
          name="periodTo"
          required
          defaultValue={initial.periodTo}
          aria-invalid={errors.periodTo ? true : undefined}
          className={inputClass}
        />
      </Field>
      {sites.length > 0 ? (
        <Field label={t("form.site")}>
          <select name="siteId" defaultValue={initial.siteId ?? ""} className={inputClass}>
            <option value="">{t("form.none")}</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {vehicles.length > 0 ? (
        <Field label={t("form.vehicle")}>
          <select name="vehicleId" defaultValue={initial.vehicleId ?? ""} className={inputClass}>
            <option value="">{t("form.none")}</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <div className="sm:col-span-2">
        <Field label={t("form.note")} hint={t("form.noteHint")} error={err("note")}>
          <input
            name="note"
            maxLength={500}
            defaultValue={initial.note ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton>{initial.id ? t("form.update") : t("form.add")}</SubmitButton>
        {initial.id || initial.transactionId ? (
          <Link
            href="/quantities"
            className="text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            {t("form.cancel")}
          </Link>
        ) : null}
      </div>
    </form>
  );
}
