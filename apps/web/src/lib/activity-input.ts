// Checks a quantity typed by a person (step 1.5). Pure, so it is tested without a database.
import { activityUnits, getActivityType } from "@esg/factors";

export interface ActivityDraft {
  id: string | null;
  activityType: string;
  categoryCode: string;
  quantity: string;
  unit: string;
  periodFrom: string;
  periodTo: string;
  siteId: string | null;
  vehicleId: string | null;
  transactionId: string | null;
  note: string | null;
}

/** Field name -> message key in the "quantities.errors" namespace. */
export type ActivityErrors = Partial<Record<keyof ActivityDraft | "form", string>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function optionalId(form: FormData, name: string): string | null | undefined {
  const v = text(form, name);
  if (v === "") return null;
  return UUID.test(v) ? v.toLowerCase() : undefined;
}

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** "1 234,5" and "1234.5" both become "1234.5". Returns null when it is not a positive number. */
export function parseQuantity(raw: string): string | null {
  const v = raw.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(v)) return null;
  return Number(v) > 0 ? v.replace(/^0+(?=\d)/, "") : null;
}

export function parseActivity(
  form: FormData,
): { ok: true; value: ActivityDraft } | { ok: false; errors: ActivityErrors } {
  const errors: ActivityErrors = {};
  const type = getActivityType(text(form, "activityType"));
  if (!type) errors.activityType = "type";
  const quantity = parseQuantity(text(form, "quantity"));
  if (quantity === null) errors.quantity = "quantity";
  const periodFrom = text(form, "periodFrom");
  const periodTo = text(form, "periodTo");
  if (!validDate(periodFrom)) errors.periodFrom = "date";
  if (!validDate(periodTo)) errors.periodTo = "date";
  if (!errors.periodFrom && !errors.periodTo) {
    const days =
      (Date.parse(`${periodTo}T00:00:00Z`) - Date.parse(`${periodFrom}T00:00:00Z`)) / 86_400_000;
    if (days < 0) errors.periodTo = "periodOrder";
    else if (days >= MAX_DAYS) errors.periodTo = "periodLength";
  }
  const unit = text(form, "unit");
  if (type && !errors.periodFrom) {
    if (!activityUnits(type.key, Number(periodFrom.slice(0, 4))).includes(unit))
      errors.unit = "unit";
  }
  const id = optionalId(form, "id");
  const siteId = optionalId(form, "siteId");
  const vehicleId = optionalId(form, "vehicleId");
  const transactionId = optionalId(form, "transactionId");
  if (
    id === undefined ||
    siteId === undefined ||
    vehicleId === undefined ||
    transactionId === undefined
  )
    errors.form = "generic";
  const note = text(form, "note");
  if (note.length > 500) errors.note = "note";

  if (Object.keys(errors).length > 0 || !type || quantity === null) return { ok: false, errors };
  return {
    ok: true,
    value: {
      id: id ?? null,
      activityType: type.key,
      categoryCode: type.categoryCode,
      quantity,
      unit,
      periodFrom,
      periodTo,
      siteId: siteId ?? null,
      vehicleId: vehicleId ?? null,
      transactionId: transactionId ?? null,
      note: note === "" ? null : note,
    },
  };
}
