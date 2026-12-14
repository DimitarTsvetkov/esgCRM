import { formatDate, formatMoney, formatNumber, type Locale } from "@esg/i18n";
import { cn } from "@esg/ui";

/** A transaction amount with an explicit sign, so colour is never the only signal. */
export function Amount({
  value,
  currency,
  direction,
  locale,
}: {
  value: string;
  currency: string;
  direction: "in" | "out";
  locale: Locale;
}) {
  const text =
    currency === "EUR"
      ? formatMoney(value, locale)
      : `${formatNumber(value, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  return (
    <span className={cn("tabular-nums whitespace-nowrap", direction === "in" && "text-brand-700")}>
      {direction === "out" ? "−" : "+"}
      {text}
    </span>
  );
}

export function BookingDate({ value, locale }: { value: string; locale: Locale }) {
  return <span className="tabular-nums whitespace-nowrap">{formatDate(value, locale)}</span>;
}

export const tableClass = "w-full min-w-[40rem] border-collapse text-sm";
export const thClass =
  "border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-secondary";
export const tdClass = "border-b border-border px-3 py-2 align-top";
