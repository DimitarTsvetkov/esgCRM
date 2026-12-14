// Pure helpers for the reduction plan page (step 2.7): input parsing and the target pathway.
import { Decimal, LIBRARY_KEYS, targetPath, targetProgress } from "@esg/calc";
import { z } from "zod";

export const TARGET_SCOPES = ["s12", "s123"] as const;
export type TargetScope = (typeof TARGET_SCOPES)[number];
export const PLAN_STATUSES = ["planned", "in_progress", "done", "dropped"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const COST_BANDS = ["low", "medium", "high"] as const;
export type CostBandValue = (typeof COST_BANDS)[number];

/** Totals of the latest footprint run of one calendar year (kg CO2e, as stored). */
export interface YearTotals {
  year: number;
  runId: string;
  scope1: string;
  scope2Location: string;
  scope3: string;
}

export interface Target {
  id: string;
  scope: TargetScope;
  baseYear: number;
  baseKg: string;
  targetYear: number;
  reductionPct: string;
  note: string | null;
}

/** Emissions a target covers: Scope 1 + location-based Scope 2 (+ Scope 3). */
export function scopeKg(t: YearTotals, scope: TargetScope): Decimal {
  const s12 = new Decimal(t.scope1).plus(t.scope2Location);
  return scope === "s123" ? s12.plus(t.scope3) : s12;
}

export interface PathwayRow {
  year: number;
  actual: number | null;
  target: number | null;
}

/** One row per year from the earliest of base year / first footprint to the target year. */
export function pathwayRows(target: Target, totals: readonly YearTotals[]): PathwayRow[] {
  const path = new Map(
    targetPath(target.baseYear, target.baseKg, target.targetYear, target.reductionPct).map((p) => [
      p.year,
      p.targetKg.toNumber(),
    ]),
  );
  const actual = new Map(totals.map((t) => [t.year, scopeKg(t, target.scope).toNumber()]));
  const first = Math.min(target.baseYear, ...actual.keys());
  const last = Math.max(target.targetYear, ...actual.keys());
  const rows: PathwayRow[] = [];
  for (let y = first; y <= last; y++) {
    rows.push({ year: y, actual: actual.get(y) ?? null, target: path.get(y) ?? null });
  }
  return rows;
}

export interface TargetStatus {
  /** Latest year after the base year with a footprint, or null. */
  year: number | null;
  actualKg: number | null;
  /** Kg the straight line allows in that year. */
  allowedKg: number | null;
  /** Share of the planned cut achieved so far (may be negative), or null. */
  progress: number | null;
  onTrack: boolean | null;
  targetKg: number;
}

export function targetStatus(target: Target, totals: readonly YearTotals[]): TargetStatus {
  const targetKg = new Decimal(target.baseKg)
    .times(new Decimal(100).minus(target.reductionPct))
    .div(100)
    .toNumber();
  const later = totals.filter((t) => t.year > target.baseYear).sort((a, b) => b.year - a.year)[0];
  if (!later) {
    return { year: null, actualKg: null, allowedKg: null, progress: null, onTrack: null, targetKg };
  }
  const actual = scopeKg(later, target.scope);
  const path = targetPath(target.baseYear, target.baseKg, target.targetYear, target.reductionPct);
  const allowed =
    path.find((p) => p.year === later.year)?.targetKg ?? path[path.length - 1]!.targetKg;
  const progress = targetProgress(target.baseKg, target.reductionPct, actual);
  return {
    year: later.year,
    actualKg: actual.toNumber(),
    allowedKg: allowed.toNumber(),
    progress: progress === null ? null : progress.toNumber(),
    onTrack: actual.lte(allowed),
    targetKg,
  };
}

// ── Form input ──────────────────────────────────────────────────────────────────

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalNumber = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s/gu, "").replace(",", "."))
  .refine((v) => v === "" || /^\d+(\.\d+)?$/u.test(v), "number")
  .transform((v) => (v === "" ? null : v))
  .optional()
  .transform((v) => v ?? null);

export const targetSchema = z
  .object({
    scope: z.enum(TARGET_SCOPES),
    baseYear: z.coerce.number().int().min(2000).max(2100),
    targetYear: z.coerce.number().int().min(2000).max(2100),
    reductionPct: z
      .string()
      .trim()
      .transform((v) => Number(v.replace(",", ".")))
      .refine((v) => Number.isFinite(v) && v > 0 && v <= 100)
      .transform((v) => Math.round(v * 100) / 100),
    note: optionalText(1000),
  })
  .refine((v) => v.targetYear > v.baseYear && v.targetYear <= v.baseYear + 30, {
    path: ["targetYear"],
    message: "years",
  });

export const actionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: optionalText(2000),
  scope: z
    .enum(["", "1", "2", "3"])
    .optional()
    .transform((v) => (v ? Number(v) : null)),
  estKg: optionalNumber,
  costBand: z
    .enum(["", ...COST_BANDS])
    .optional()
    .transform((v) => (v ? (v as CostBandValue) : null)),
  ownerUserId: z
    .union([z.literal(""), z.uuid()])
    .optional()
    .transform((v) => v || null),
  dueDate: z
    .union([z.literal(""), z.iso.date()])
    .optional()
    .transform((v) => v || null),
  status: z.enum(PLAN_STATUSES).default("planned"),
});
export type ActionInput = z.infer<typeof actionSchema>;

export function isLibraryKey(key: unknown): key is string {
  return typeof key === "string" && LIBRARY_KEYS.includes(key);
}

/** Reads a FormData into a plain object of strings (files are ignored). */
export function formObject(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** What the passport freezes of the plan: active targets, completed actions, count in progress. */
export function buildSnapshotPlan(
  targets: readonly Target[],
  actions: ReadonlyArray<{
    libraryKey: string | null;
    title: string;
    status: PlanStatus;
    completedAt: string | null;
    estKg: string | null;
  }>,
) {
  const done = actions
    .filter((a) => a.status === "done" && a.completedAt)
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))
    .slice(0, 8)
    .map((a) => ({
      libraryKey: a.libraryKey,
      title: a.title,
      completedAt: a.completedAt!.slice(0, 10),
      estKg: a.estKg,
    }));
  const inProgress = actions.filter((a) => a.status === "in_progress").length;
  if (targets.length === 0 && done.length === 0 && inProgress === 0) return null;
  return {
    targets: targets.map((t) => ({
      scope: t.scope,
      baseYear: t.baseYear,
      baseKg: t.baseKg,
      targetYear: t.targetYear,
      reductionPct: t.reductionPct,
    })),
    done,
    inProgress,
  };
}
