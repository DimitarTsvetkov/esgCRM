import { AlertTriangle, CheckCircle2, CircleAlert, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-primary",
        className,
      )}
    >
      {children}
    </span>
  );
}

export type Status = "good" | "warning" | "serious" | "critical" | "neutral";

const STATUS: Record<Status, { icon: typeof Info; text: string; dot: string }> = {
  good: { icon: CheckCircle2, text: "text-status-good-text", dot: "text-status-good" },
  warning: { icon: AlertTriangle, text: "text-status-warning-text", dot: "text-status-warning" },
  serious: { icon: CircleAlert, text: "text-status-serious-text", dot: "text-status-serious" },
  critical: { icon: XCircle, text: "text-status-critical-text", dot: "text-status-critical" },
  neutral: { icon: Info, text: "text-secondary", dot: "text-secondary" },
};

/** A status always has an icon and a label, so meaning never depends on colour alone. */
export function StatusBadge({ status, children }: { status: Status; children: ReactNode }) {
  const { icon: Icon, text, dot } = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-1 px-2.5 py-0.5 text-xs font-medium",
        text,
      )}
    >
      <Icon aria-hidden="true" className={cn("size-3.5", dot)} />
      {children}
    </span>
  );
}
