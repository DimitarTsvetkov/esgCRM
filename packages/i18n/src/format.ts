// Locale-aware formatters. Every number, date, amount and unit shown to a user goes through here.
// Inputs are strings or Decimal-like values so stored precision is never lost before display.
export const LOCALES = ["bg", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "bg";

/** Fixed euro conversion rate for the Bulgarian lev. */
export const BGN_PER_EUR = "1.95583";

const INTL_LOCALE: Record<Locale, string> = { bg: "bg-BG", en: "en-GB" };

/** Anything with an exact decimal string form: string, Decimal, bigint or (for display only) number. */
export type Numeric = string | number | bigint | { toFixed(): string };

// Intl.NumberFormat accepts decimal strings (ES2023), so large or precise values stay exact.
type IntlNumeric = number | bigint | `${number}`;
const toIntl = (v: Numeric): IntlNumeric => {
  if (typeof v === "number" || typeof v === "bigint") return v;
  return (typeof v === "string" ? v : v.toFixed()) as `${number}`;
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

function nf(locale: Locale, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  // "always" groups 4-digit numbers too (bg-BG skips them by default): 1 234, not 1234.
  return new Intl.NumberFormat(INTL_LOCALE[locale], { useGrouping: "always", ...options });
}

export interface NumberOptions {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

export function formatNumber(value: Numeric, locale: Locale, options: NumberOptions = {}): string {
  return nf(locale, { maximumFractionDigits: 2, ...options }).format(toIntl(value));
}

export function formatMoney(eur: Numeric, locale: Locale, options: NumberOptions = {}): string {
  return nf(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  }).format(toIntl(eur));
}

/** Formats a ratio (0.125 → 12,5 % / 12.5%). */
export function formatPercent(ratio: Numeric, locale: Locale, options: NumberOptions = {}): string {
  const text = nf(locale, { style: "percent", maximumFractionDigits: 1, ...options }).format(
    toIntl(ratio),
  );
  // Bulgarian typography separates the percent sign with a no-break space.
  return locale === "bg" ? text.replace(/\s?%$/, "\u00a0%") : text;
}

export const EMISSION_UNITS: Record<"kg" | "t", Record<Locale, string>> = {
  kg: { bg: "кг CO₂e", en: "kg CO₂e" },
  t: { bg: "т CO₂e", en: "tCO₂e" },
};

/**
 * Formats an emission amount given in kilograms of CO₂e.
 * With unit "t" the value is divided by 1,000 (12 400 kg → 12,4 т CO₂e / 12.4 tCO₂e).
 */
export function formatEmissions(
  kgCo2e: Numeric,
  locale: Locale,
  { unit = "t", ...options }: NumberOptions & { unit?: "kg" | "t" } = {},
): string {
  const value = unit === "t" ? shiftDecimal(kgCo2e, -3) : toIntl(kgCo2e);
  const number = nf(locale, { maximumFractionDigits: 1, ...options }).format(value);
  return `${number}\u00a0${EMISSION_UNITS[unit][locale]}`;
}

/** Formats energy given in kWh, switching to MWh from 1 000 kWh unless a unit is forced. */
export function formatEnergy(
  kwh: Numeric,
  locale: Locale,
  { unit, ...options }: NumberOptions & { unit?: "kWh" | "MWh" } = {},
): string {
  const kwhNumber = Number(toIntl(kwh));
  const chosen = unit ?? (Math.abs(kwhNumber) >= 1000 ? "MWh" : "kWh");
  const value = chosen === "MWh" ? shiftDecimal(kwh, -3) : toIntl(kwh);
  return `${nf(locale, { maximumFractionDigits: 1, ...options }).format(value)}\u00a0${chosen}`;
}

export type DateStyle = "short" | "long";

/** bg: 12.12.2026 (short) / 12 декември 2026 г. (long). en: 12/12/2026 / 12 Dec 2026. */
export function formatDate(
  date: Date | string,
  locale: Locale,
  style: DateStyle = "short",
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date: ${String(date)}`);
  const options: Intl.DateTimeFormatOptions =
    style === "short"
      ? { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Sofia" }
      : {
          day: "numeric",
          month: locale === "bg" ? "long" : "short",
          year: "numeric",
          timeZone: "Europe/Sofia",
        };
  const text = new Intl.DateTimeFormat(INTL_LOCALE[locale], options).format(d);
  // Short Bulgarian dates drop the trailing "г." (12.12.2026); long ones keep it.
  return locale === "bg" && style === "short" ? text.replace(/\s?г\.$/, "") : text;
}

/** Date and time in Sofia time. bg: 12.12.2026, 14:05. en: 12/12/2026, 14:05. */
export function formatDateTime(date: Date | string, locale: Locale): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date: ${String(date)}`);
  const time = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Sofia",
  }).format(d);
  return `${formatDate(d, locale)}, ${time.replace(/\s?ч\.$/, "")}`;
}

/** Moves the decimal point of an exact decimal string without going through floating point. */
function shiftDecimal(value: Numeric, places: number): `${number}` {
  const raw = toIntl(value);
  if (typeof raw === "number" && !Number.isFinite(raw)) throw new RangeError("Non-finite value");
  const text = typeof raw === "string" ? raw : raw.toString();
  const match = /^(-?\d+(?:\.\d+)?)(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) throw new RangeError(`Not a decimal: ${text}`);
  const exponent = Number(match[2] ?? 0) + places;
  return `${match[1]}e${exponent}` as `${number}`;
}
