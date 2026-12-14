// Shape of the catalogue file (vs-2026.yaml). Checked with zod when the JSON is built and in tests.
import { z } from "zod";

const text = z.string().min(1);
const labels = { en: text, bg: text };

export const COLUMN_TYPES = ["text", "number", "bool", "select"] as const;
export const DATAPOINT_TYPES = [
  "number",
  "integer",
  "percent",
  "text",
  "longtext",
  "yesno",
  "select",
  "url",
  "table",
] as const;
export type DatapointType = (typeof DATAPOINT_TYPES)[number];

export const columnSchema = z.object({
  key: z.string().regex(/^[a-z_]+$/),
  type: z.enum(COLUMN_TYPES),
  unit: z.string().optional(),
  required: z.boolean().optional(),
  options: z.array(z.string()).optional(),
  ...labels,
});
export type Column = z.infer<typeof columnSchema>;

export const rowSchema = z.object({ key: z.string().regex(/^[a-z_]+$/), ...labels });
export type FixedRow = z.infer<typeof rowSchema>;

export const datapointSchema = z
  .object({
    code: z.string().regex(/^B([1-9]|1[01])\.[a-z0-9_]+$/),
    para: text,
    type: z.enum(DATAPOINT_TYPES),
    unit: z.string().optional(),
    options: z.array(z.string()).optional(),
    option_labels: z.record(z.string(), z.object(labels)).optional(),
    conditional: z.boolean().optional(),
    smallVoluntary: z.boolean().optional(),
    annexII: z.boolean().optional(),
    source: z.enum(["manual", "profile", "calc"]),
    prefill: z.string().optional(),
    columns: z.array(columnSchema).optional(),
    rows: z.array(rowSchema).optional(),
    label_en: text,
    label_bg: text,
    help_en: text.optional(),
    help_bg: text.optional(),
  })
  .superRefine((d, ctx) => {
    if (d.type === "table" && !d.columns?.length) {
      ctx.addIssue({ code: "custom", message: `${d.code}: a table needs columns` });
    }
    if (d.type !== "table" && (d.columns || d.rows)) {
      ctx.addIssue({ code: "custom", message: `${d.code}: only tables have columns or rows` });
    }
    const selects = [
      ...(d.type === "select" ? [d.options ?? []] : []),
      ...(d.columns ?? []).filter((c) => c.type === "select").map((c) => c.options ?? []),
    ];
    for (const options of selects) {
      if (!options.length)
        ctx.addIssue({ code: "custom", message: `${d.code}: select without options` });
      for (const o of options) {
        if (!d.option_labels?.[o]) {
          ctx.addIssue({ code: "custom", message: `${d.code}: option ${o} has no labels` });
        }
      }
    }
    if ((d.help_en == null) !== (d.help_bg == null)) {
      ctx.addIssue({
        code: "custom",
        message: `${d.code}: help text must exist in both languages`,
      });
    }
    if (d.prefill && d.source === "manual") {
      ctx.addIssue({ code: "custom", message: `${d.code}: a manual datapoint has no prefill` });
    }
  });
export type Datapoint = z.infer<typeof datapointSchema>;

export const sectionSchema = z.object({
  code: z.string().regex(/^B([1-9]|1[01])$/),
  para: text,
  title_en: text,
  title_bg: text,
  intro_en: text.optional(),
  intro_bg: text.optional(),
  datapoints: z.array(datapointSchema).min(1),
});
export type Section = z.infer<typeof sectionSchema>;

export const catalogueSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    version: z.number().int().positive(),
    title_en: text,
    title_bg: text,
    source: text,
    sections: z.array(sectionSchema).min(1),
  })
  .superRefine((c, ctx) => {
    const codes = new Set<string>();
    for (const s of c.sections) {
      for (const d of s.datapoints) {
        if (!d.code.startsWith(`${s.code}.`)) {
          ctx.addIssue({ code: "custom", message: `${d.code} is not in section ${s.code}` });
        }
        if (codes.has(d.code)) ctx.addIssue({ code: "custom", message: `duplicate ${d.code}` });
        codes.add(d.code);
      }
    }
  });
export type Catalogue = z.infer<typeof catalogueSchema>;
