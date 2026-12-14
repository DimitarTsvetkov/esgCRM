// Validates a column mapping sent back from the browser before it is used or saved.
import { DATE_FORMATS, type TableTemplate } from "@esg/ingest";
import { z } from "zod";

const col = z.number().int().min(0).max(199);

export const templateSchema = z
  .object({
    headerRow: z.number().int().min(0).max(199),
    columnMap: z.object({
      date: col,
      amountMode: z.enum(["signed", "split", "indicator"]),
      amount: col.optional(),
      debit: col.optional(),
      credit: col.optional(),
      indicator: col.optional(),
      currency: col.optional(),
      description: z.array(col).max(10).optional(),
      counterparty: col.optional(),
      counterpartyIban: col.optional(),
      reference: col.optional(),
      account: col.optional(),
    }),
    dateFormat: z.enum(DATE_FORMATS),
    decimalSep: z.enum([",", "."]),
    defaultCurrency: z.enum(["EUR", "BGN", "USD", "GBP"]),
  })
  .refine((t) => {
    const m = t.columnMap;
    if (m.amountMode === "split") return m.debit !== undefined && m.credit !== undefined;
    if (m.amountMode === "indicator") return m.amount !== undefined && m.indicator !== undefined;
    return m.amount !== undefined;
  });

/** The template, or null if it is malformed. Drops undefined keys (exactOptionalPropertyTypes). */
export function parseTemplate(json: unknown): TableTemplate | null {
  let value: unknown = json;
  if (typeof json === "string") {
    try {
      value = JSON.parse(json);
    } catch {
      return null;
    }
  }
  const parsed = templateSchema.safeParse(value);
  if (!parsed.success) return null;
  return JSON.parse(JSON.stringify(parsed.data)) as TableTemplate;
}
