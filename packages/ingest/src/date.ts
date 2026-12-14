import { DATE_FORMATS, type DateFormat } from "./types";

const PATTERNS: Record<
  DateFormat,
  { re: RegExp; order: ["d" | "m" | "y", "d" | "m" | "y", "d" | "m" | "y"] }
> = {
  "dd.MM.yyyy": { re: /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, order: ["d", "m", "y"] },
  "dd/MM/yyyy": { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ["d", "m", "y"] },
  "dd-MM-yyyy": { re: /^(\d{1,2})-(\d{1,2})-(\d{4})$/, order: ["d", "m", "y"] },
  "yyyy-MM-dd": { re: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, order: ["y", "m", "d"] },
  "MM/dd/yyyy": { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ["m", "d", "y"] },
  "dd.MM.yy": { re: /^(\d{1,2})\.(\d{1,2})\.(\d{2})$/, order: ["d", "m", "y"] },
};

const pad = (n: number) => String(n).padStart(2, "0");

/** A real calendar date as "yyyy-MM-dd", or null. */
export function isoDate(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > last) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Reads a booking date in the given format into "yyyy-MM-dd". A time after the date
 * ("31.12.2025 14:05") is ignored. Excel dates arrive already as "yyyy-MM-dd".
 */
export function parseDate(value: unknown, format: DateFormat): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : isoDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value !== "string") return null;
  const s = value.trim().split(/[\sT]/)[0] ?? "";
  // Spreadsheet cells are normalised to ISO before they get here, whatever the template says.
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const { re, order } = PATTERNS[format];
  const m = re.exec(s);
  if (!m) return null;
  const parts = { d: 0, m: 0, y: 0 };
  order.forEach((key, i) => {
    parts[key] = Number(m[i + 1]);
  });
  if (format === "dd.MM.yy") parts.y += 2000;
  return isoDate(parts.y, parts.m, parts.d);
}

/** The format that reads the most sample values (ties go to the Bulgarian dd.MM.yyyy). */
export function guessDateFormat(samples: readonly string[]): DateFormat {
  let best: DateFormat = "dd.MM.yyyy";
  let bestScore = 0;
  for (const f of DATE_FORMATS) {
    // Only the format's own pattern counts here (parseDate also accepts ISO dates).
    const { re } = PATTERNS[f];
    const score = samples.filter((s) => {
      const head = s.trim().split(/[\sT]/)[0] ?? "";
      return re.test(head) && parseDate(head, f) !== null;
    }).length;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}
