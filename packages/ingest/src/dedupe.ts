// Node-only: the duplicate check. A file imported twice, or two statements that overlap,
// never create the same transaction twice (unique on organization_id + dedupe_hash).
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { normalizeText } from "./normalize";
import type { ParsedTransaction } from "./types";

/**
 * sha256(org | date | amount | currency | direction | description | n). n counts identical rows
 * within the same file, so two real coffees of the same price on the same day stay two
 * transactions, while importing the same file again matches both. The account is left out on
 * purpose: a CSV export may not name the account while the XML statement of the same account
 * does, and the same payment must still match.
 */
export function dedupeHashes(organizationId: string, rows: readonly ParsedTransaction[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((t) => {
    const key = [
      organizationId,
      t.bookedAt,
      new Decimal(t.amount).toFixed(6),
      t.currency,
      t.direction,
      normalizeText(t.description),
    ].join("|");
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return createHash("sha256").update(`${key}|${n}`).digest("hex");
  });
}

export function sha256Hex(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}
