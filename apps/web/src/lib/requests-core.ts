// Pure helpers for data requests (step 2.4): no server or database code, so they can be unit tested.
import type { Status } from "@esg/ui";
import { z } from "zod";

export const REQUEST_STATUSES = [
  "sent",
  "opened",
  "in_progress",
  "submitted",
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "expired",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_TEMPLATES = ["carbon_snapshot", "vsme_basic"] as const;
export type RequestTemplate = (typeof REQUEST_TEMPLATES)[number];

/** Waiting for the company: it can still answer. */
export const OPEN_STATUSES: readonly RequestStatus[] = ["sent", "opened", "in_progress"];
/** Waiting for the requester to look at the answer. */
export const TO_REVIEW: readonly RequestStatus[] = ["submitted"];

/** The filter groups on the requests page. */
export const REQUEST_FILTERS = ["all", "waiting", "review", "rejected", "done"] as const;
export type RequestFilter = (typeof REQUEST_FILTERS)[number];

export const FILTER_STATUSES: Record<RequestFilter, readonly RequestStatus[] | null> = {
  all: null,
  waiting: OPEN_STATUSES,
  review: TO_REVIEW,
  rejected: ["rejected"],
  done: ["accepted", "declined", "withdrawn", "expired"],
};

export function parseRequestFilter(value: unknown): RequestFilter {
  return (REQUEST_FILTERS as readonly unknown[]).includes(value) ? (value as RequestFilter) : "all";
}

export const isRequestStatus = (v: unknown): v is RequestStatus =>
  (REQUEST_STATUSES as readonly unknown[]).includes(v);

export const isRequestTemplate = (v: unknown): v is RequestTemplate =>
  (REQUEST_TEMPLATES as readonly unknown[]).includes(v);

/** The badge colour of a status; the badge always carries the status name too. */
export function statusTone(status: RequestStatus): Status {
  switch (status) {
    case "accepted":
      return "good";
    case "submitted":
      return "warning";
    case "rejected":
      return "serious";
    case "declined":
    case "expired":
      return "critical";
    default:
      return "neutral";
  }
}

/** Overdue when the company can still answer and the due date has passed (dates as YYYY-MM-DD). */
export function isRequestOverdue(due: string | null, status: string, today: string): boolean {
  return due !== null && due < today && (OPEN_STATUSES as readonly string[]).includes(status);
}

/** The link the requester sends to the company. */
export function requestLink(origin: string, locale: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/${locale}/r/${token}`;
}

export const isRequestToken = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/** Reporting years offered in the form: the last five full years and the current one. */
export function reportingYears(today: string): number[] {
  const year = Number(today.slice(0, 4));
  return Array.from({ length: 6 }, (_, i) => year - i);
}

/** Default due date: 30 days from today. */
export function defaultDueDate(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 30);
  return d.toISOString().slice(0, 10);
}

/**
 * What the company shared, frozen at submission. Kept small and readable: the passport itself
 * (shared by id) holds the full, hash-checked figures.
 */
export const submissionSchema = z.object({
  reportCode: z.string(),
  year: z.number().int(),
  validUntil: z.string(),
  totalKg: z.string().nullable(),
  scope1Kg: z.string().nullable(),
  scope2Kg: z.string().nullable(),
  scope3Kg: z.string().nullable(),
  score: z.number().nullable(),
  band: z.string().nullable(),
  completeness: z.number().nullable(),
  preliminary: z.boolean(),
  methodology: z.string(),
});
export type Submission = z.infer<typeof submissionSchema>;

/** A stored submission, or null when it is missing or not in the expected shape. */
export function readSubmission(value: unknown): Submission | null {
  const r = submissionSchema.safeParse(value);
  return r.success ? r.data : null;
}

/** Counts per filter group, from a list of statuses. */
export function filterCounts(statuses: readonly string[]): Record<RequestFilter, number> {
  const counts = Object.fromEntries(REQUEST_FILTERS.map((f) => [f, 0])) as Record<
    RequestFilter,
    number
  >;
  for (const s of statuses) {
    counts.all += 1;
    for (const f of REQUEST_FILTERS) {
      if (f !== "all" && FILTER_STATUSES[f]!.includes(s as RequestStatus)) counts[f] += 1;
    }
  }
  return counts;
}
