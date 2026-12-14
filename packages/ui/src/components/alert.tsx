import { CheckCircle2, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

/** Inline feedback for forms. Errors are announced immediately; info politely. */
export function Alert({
  tone,
  children,
  className,
}: {
  tone: "error" | "info";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "error" ? XCircle : CheckCircle2;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-input)] border px-3 py-2 text-sm",
        tone === "error"
          ? "border-danger-600/40 bg-danger-50 text-danger-600"
          : "border-brand-600/40 bg-brand-50 text-primary",
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
