import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "../cn";

export interface KpiDelta {
  /** Relative change, e.g. -0.12 for 12 % less. For emissions, lower is better. */
  ratio: number;
  /** The whole change in words, e.g. "−12% спрямо 2025". Never colour alone. */
  text: string;
}

/**
 * One headline number. The delta carries an arrow, a word label and a status colour;
 * a fall is good because less CO₂e is better.
 */
export function KpiTile({
  label,
  value,
  hint,
  delta,
  accent,
  className,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  delta?: KpiDelta | null | undefined;
  /** Optional colour swatch tying the tile to a chart series (e.g. a scope). */
  accent?: string;
  className?: string;
}) {
  const direction = !delta
    ? null
    : delta.ratio < -0.0005
      ? "down"
      : delta.ratio > 0.0005
        ? "up"
        : "flat";
  const Icon = direction === "down" ? ArrowDownRight : direction === "up" ? ArrowUpRight : Minus;
  const tone =
    direction === "down"
      ? "text-status-good-text"
      : direction === "up"
        ? "text-status-serious-text"
        : "text-secondary";
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface-1 p-4",
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm text-secondary">
        {accent ? (
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: accent }} />
        ) : null}
        {label}
      </p>
      <p className="text-2xl leading-8 font-semibold text-primary">{value}</p>
      {delta ? (
        <p className={cn("flex items-center gap-1 text-xs font-medium", tone)}>
          <Icon aria-hidden="true" className="size-3.5" />
          {delta.text}
        </p>
      ) : null}
      {hint ? <p className="text-xs text-secondary">{hint}</p> : null}
    </div>
  );
}
