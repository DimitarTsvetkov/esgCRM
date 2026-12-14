"use client";

import { Alert, Button, cn, type ButtonProps } from "@esg/ui";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Label above the control, hint below. Wrapping the control in the label links them for screen readers. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  /** Validation message, shown in place of the hint and announced to screen readers. */
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-primary">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="font-medium text-danger-600">
          {error}
        </span>
      ) : hint ? (
        <span className="text-secondary">{hint}</span>
      ) : null}
    </label>
  );
}

export const inputClass =
  "h-10 w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-3 text-sm text-primary placeholder:text-secondary";

/** A submit button that shows a busy state while its form's server action runs. */
export function SubmitButton({ className, ...props }: Omit<ButtonProps, "type" | "loading">) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={pending} className={cn(className)} {...props} />;
}

export function FormMessage({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return <Alert tone={tone}>{children}</Alert>;
}
