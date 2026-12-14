"use client";

import { Button, cn } from "@esg/ui";
import { suggestSizeBand } from "@esg/validation";
import { getNace, NACE_ITEMS, naceLabel } from "@esg/validation/nace";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useMemo, useState, type ReactNode } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { previousStep, type CompanyProfile, type SetupStep } from "@/lib/profile-core";
import type { SiteRow, VehicleRow } from "@/lib/profile";
import {
  saveCompany,
  saveDataSource,
  saveGoal,
  saveOperations,
  savePeople,
  skipStep,
  type SetupState,
} from "./actions";

/** Drops the client-only React key before a row is sent to the server. */
function withoutKey<T extends { key: number | string }>(row: T): Omit<T, "key"> {
  const copy: Partial<T> = { ...row };
  delete copy.key;
  return copy as Omit<T, "key">;
}

const selectClass = inputClass;

/** Error banner, the step's fields, and Back / Skip / Save buttons. */
function StepForm({
  step,
  action,
  state,
  editable,
  children,
}: {
  step: SetupStep;
  action: (formData: FormData) => void;
  state: SetupState;
  editable: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("setup");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const back = previousStep(step);
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="step" value={step} />
      {state.error ? <FormMessage tone="error">{tErrors(state.error)}</FormMessage> : null}
      <fieldset disabled={!editable} className="flex flex-col gap-5">
        {children}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        {back ? (
          <Link
            href={`/setup/${back}`}
            className="text-sm font-medium text-brand-700 hover:underline"
          >
            {t("back")}
          </Link>
        ) : (
          <span />
        )}
        {editable ? (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="ghost" formAction={skipStep} formNoValidate>
              {t("skip")}
            </Button>
            <SubmitButton>{step === "goal" ? t("finish") : t("saveAndContinue")}</SubmitButton>
          </div>
        ) : null}
      </div>
    </form>
  );
}

export function CompanyForm({
  profile,
  editable,
  locale,
}: {
  profile: CompanyProfile;
  editable: boolean;
  locale: "bg" | "en";
}) {
  const t = useTranslations("setup");
  const [state, action] = useActionState(saveCompany, {});
  const [nace, setNace] = useState(profile.naceCode ?? "");
  const [revenue, setRevenue] = useState(profile.revenueEur ?? "");
  const options = useMemo(() => NACE_ITEMS.filter((i) => i.level === 4 || i.level === 2), []);
  const selected = getNace(nace.split(" ")[0] ?? "");
  const suggestion = suggestSizeBand({
    headcount: profile.headcount,
    turnoverEur: /^\d+(\.\d+)?$/.test(revenue) ? revenue : null,
  });
  const year = new Date().getFullYear();
  const years = [year - 3, year - 2, year - 1, year];
  const fe = state.fieldErrors ?? {};
  return (
    <StepForm step="company" action={action} state={state} editable={editable}>
      <Field label={t("company.legalName")}>
        <input
          name="legalName"
          required
          minLength={2}
          maxLength={300}
          defaultValue={profile.legalName}
          className={inputClass}
        />
      </Field>
      <Field
        label={t("company.eik")}
        hint={t("company.eikHint")}
        error={fe.eik ? t(fe.eik) : undefined}
      >
        <input
          name="eik"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          defaultValue={profile.eik ?? ""}
          aria-invalid={fe.eik ? true : undefined}
          className={inputClass}
        />
      </Field>
      <Field
        label={t("company.nace")}
        hint={
          selected ? `${selected.code} · ${naceLabel(selected, locale)}` : t("company.naceHint")
        }
        error={fe.naceCode ? t(fe.naceCode) : undefined}
      >
        <input
          name="naceCode"
          list="nace-options"
          autoComplete="off"
          value={nace}
          onChange={(e) => setNace(e.target.value)}
          aria-invalid={fe.naceCode ? true : undefined}
          className={inputClass}
        />
      </Field>
      <datalist id="nace-options">
        {options.map((i) => (
          <option key={i.code} value={i.code}>
            {naceLabel(i, locale)}
          </option>
        ))}
      </datalist>
      {locale === "bg" ? (
        <p className="-mt-3 text-xs text-secondary">{t("company.naceEnglishOnly")}</p>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("company.reportingYear")}>
          <select
            name="reportingYear"
            defaultValue={String(profile.reportingYear ?? year - 1)}
            className={selectClass}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("company.currency")}>
          <input
            value={t("company.currencyValue")}
            readOnly
            className={cn(inputClass, "bg-surface-2")}
          />
        </Field>
      </div>
      <Field label={t("company.revenue")} hint={t("company.revenueHint")}>
        <input
          name="revenueEur"
          inputMode="decimal"
          value={revenue}
          onChange={(e) => setRevenue(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field
        label={t("company.sizeBand")}
        hint={
          suggestion
            ? `${t("company.sizeBandHint")} ${t("company.suggested", { band: t(`company.sizeBands.${suggestion}`) })}`
            : t("company.sizeBandHint")
        }
      >
        <select
          name="sizeBand"
          defaultValue={profile.sizeBand ?? suggestion ?? ""}
          className={selectClass}
        >
          <option value="">{t("company.notSet")}</option>
          {(["micro", "small", "medium", "large"] as const).map((b) => (
            <option key={b} value={b}>
              {t(`company.sizeBands.${b}`)}
            </option>
          ))}
        </select>
      </Field>
    </StepForm>
  );
}

const SITE_TYPES = ["office", "warehouse", "plant", "shop", "other"] as const;
const HEATING = [
  "natural_gas",
  "district_heating",
  "electric",
  "heat_pump",
  "heating_oil",
  "lpg",
  "wood",
  "coal",
  "none",
  "other",
] as const;
const KINDS = ["car", "van", "truck", "other"] as const;
const FUELS = ["diesel", "petrol", "lpg", "cng", "ev", "hybrid", "other"] as const;

interface SiteDraft {
  key: number;
  id?: string;
  name: string;
  type: string;
  city: string;
  heating: string;
}
interface VehicleDraft {
  key: number;
  kind: string;
  fuel: string;
  count: string;
}

let nextKey = 1;

export function OperationsForm({
  sites,
  vehicles,
  editable,
}: {
  sites: SiteRow[];
  vehicles: VehicleRow[];
  editable: boolean;
}) {
  const t = useTranslations("setup.operations");
  const [state, action] = useActionState(saveOperations, {});
  const [siteRows, setSiteRows] = useState<SiteDraft[]>(() =>
    sites.map((s) => ({
      key: nextKey++,
      id: s.id,
      name: s.name,
      type: s.type,
      city: s.city ?? "",
      heating: s.heating ?? "",
    })),
  );
  const [vehicleRows, setVehicleRows] = useState<VehicleDraft[]>(() =>
    vehicles.map((v) => ({ key: nextKey++, kind: v.kind, fuel: v.fuel, count: String(v.count) })),
  );
  const updateSite = (key: number, patch: Partial<SiteDraft>) =>
    setSiteRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const updateVehicle = (key: number, patch: Partial<VehicleDraft>) =>
    setVehicleRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <StepForm step="operations" action={action} state={state} editable={editable}>
      <input type="hidden" name="sites" value={JSON.stringify(siteRows.map(withoutKey))} />
      <input type="hidden" name="vehicles" value={JSON.stringify(vehicleRows.map(withoutKey))} />
      <section className="flex flex-col gap-3" aria-labelledby="sites-title">
        <div>
          <h2 id="sites-title" className="font-semibold">
            {t("sites")}
          </h2>
          <p className="text-sm text-secondary">{t("sitesHint")}</p>
        </div>
        {siteRows.length === 0 ? <p className="text-sm text-secondary">{t("noSites")}</p> : null}
        {siteRows.map((s, i) => (
          <fieldset
            key={s.key}
            className="grid gap-3 rounded-[var(--radius-input)] border border-border p-4 sm:grid-cols-2"
          >
            <legend className="px-1 text-sm font-medium">
              {t("siteNumber", { number: i + 1 })}
            </legend>
            <Field label={t("siteName")}>
              <input
                required
                maxLength={200}
                value={s.name}
                onChange={(e) => updateSite(s.key, { name: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={t("siteType")}>
              <select
                value={s.type}
                onChange={(e) => updateSite(s.key, { type: e.target.value })}
                className={selectClass}
              >
                {SITE_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {t(`siteTypes.${v}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("siteCity")}>
              <input
                maxLength={200}
                value={s.city}
                onChange={(e) => updateSite(s.key, { city: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={t("heating")}>
              <select
                value={s.heating}
                onChange={(e) => updateSite(s.key, { heating: e.target.value })}
                className={selectClass}
              >
                <option value="">{t("heatingTypes.unknown")}</option>
                {HEATING.map((v) => (
                  <option key={v} value={v}>
                    {t(`heatingTypes.${v}`)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSiteRows((rows) => rows.filter((r) => r.key !== s.key))}
              >
                <Trash2 aria-hidden="true" />
                {t("removeSite", { number: i + 1 })}
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setSiteRows((rows) => [
                ...rows,
                { key: nextKey++, name: "", type: "office", city: "", heating: "" },
              ])
            }
          >
            <Plus aria-hidden="true" />
            {t("addSite")}
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="vehicles-title">
        <div>
          <h2 id="vehicles-title" className="font-semibold">
            {t("vehicles")}
          </h2>
          <p className="text-sm text-secondary">{t("vehiclesHint")}</p>
        </div>
        {vehicleRows.length === 0 ? (
          <p className="text-sm text-secondary">{t("noVehicles")}</p>
        ) : null}
        {vehicleRows.map((v, i) => (
          <fieldset
            key={v.key}
            className="grid items-end gap-3 rounded-[var(--radius-input)] border border-border p-4 sm:grid-cols-[1fr_1fr_8rem_auto]"
          >
            <legend className="px-1 text-sm font-medium">
              {t("vehicleNumber", { number: i + 1 })}
            </legend>
            <Field label={t("vehicleKind")}>
              <select
                value={v.kind}
                onChange={(e) => updateVehicle(v.key, { kind: e.target.value })}
                className={selectClass}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`vehicleKinds.${k}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("fuel")}>
              <select
                value={v.fuel}
                onChange={(e) => updateVehicle(v.key, { fuel: e.target.value })}
                className={selectClass}
              >
                {FUELS.map((f) => (
                  <option key={f} value={f}>
                    {t(`fuels.${f}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("count")}>
              <input
                type="number"
                required
                min={1}
                max={100000}
                value={v.count}
                onChange={(e) => updateVehicle(v.key, { count: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setVehicleRows((rows) => rows.filter((r) => r.key !== v.key))}
            >
              <Trash2 aria-hidden="true" />
              <span className="sr-only">{t("removeVehicle", { number: i + 1 })}</span>
            </Button>
          </fieldset>
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setVehicleRows((rows) => [
                ...rows,
                { key: nextKey++, kind: "car", fuel: "diesel", count: "1" },
              ])
            }
          >
            <Plus aria-hidden="true" />
            {t("addVehicle")}
          </Button>
        </div>
      </section>
    </StepForm>
  );
}

export function PeopleForm({ profile, editable }: { profile: CompanyProfile; editable: boolean }) {
  const t = useTranslations("setup.people");
  const tSetup = useTranslations("setup");
  const [state, action] = useActionState(savePeople, {});
  const fe = state.fieldErrors ?? {};
  const num = (v: number | string | null) => (v === null ? "" : String(v));
  return (
    <StepForm step="people" action={action} state={state} editable={editable}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("headcount")} hint={t("headcountHint")}>
          <input
            name="headcount"
            type="number"
            min={0}
            defaultValue={num(profile.headcount)}
            className={inputClass}
          />
        </Field>
        <Field label={t("fte")} hint={t("fteHint")}>
          <input
            name="employeesFte"
            inputMode="decimal"
            defaultValue={num(profile.employeesFte)}
            className={inputClass}
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">{t("genderTitle")}</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("women")}
            error={fe.headcountWomen ? tSetup(fe.headcountWomen) : undefined}
          >
            <input
              name="headcountWomen"
              type="number"
              min={0}
              defaultValue={num(profile.headcountWomen)}
              className={inputClass}
            />
          </Field>
          <Field label={t("men")}>
            <input
              name="headcountMen"
              type="number"
              min={0}
              defaultValue={num(profile.headcountMen)}
              className={inputClass}
            />
          </Field>
        </div>
      </fieldset>
    </StepForm>
  );
}

function ChoiceList({
  name,
  options,
  defaultValue,
}: {
  name: string;
  options: Array<{ value: string; title: string; description?: string; disabled?: boolean }>;
  defaultValue: string | null;
}) {
  return (
    <div className="grid gap-2">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 p-4",
            "has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
            o.disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            required
            disabled={o.disabled}
            defaultChecked={defaultValue === o.value}
            className="mt-1 accent-[var(--brand-600)]"
          />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{o.title}</span>
            {o.description ? <span className="text-sm text-secondary">{o.description}</span> : null}
          </span>
        </label>
      ))}
    </div>
  );
}

export function DataSourceForm({
  profile,
  editable,
}: {
  profile: CompanyProfile;
  editable: boolean;
}) {
  const t = useTranslations("setup.data.options");
  const [state, action] = useActionState(saveDataSource, {});
  const values = ["bank_upload", "accounting_export", "manual", "open_banking"] as const;
  return (
    <StepForm step="data" action={action} state={state} editable={editable}>
      <ChoiceList
        name="choice"
        defaultValue={profile.dataSourceChoice}
        options={values.map((v) => ({
          value: v,
          title: t(`${v}.title`),
          description: t(`${v}.description`),
          disabled: v === "open_banking",
        }))}
      />
    </StepForm>
  );
}

export function GoalForm({ profile, editable }: { profile: CompanyProfile; editable: boolean }) {
  const t = useTranslations("setup.goal.options");
  const [state, action] = useActionState(saveGoal, {});
  const values = ["bank_asked", "customer_asked", "tender", "own_initiative"] as const;
  return (
    <StepForm step="goal" action={action} state={state} editable={editable}>
      <ChoiceList
        name="goal"
        defaultValue={profile.onboardingGoal}
        options={values.map((v) => ({ value: v, title: t(v) }))}
      />
    </StepForm>
  );
}
