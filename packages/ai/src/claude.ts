// Claude for the payments the rules could not decide. One request handles up to 50 payments;
// the answer is constrained to a JSON schema whose category_code is an enum of the taxonomy.
import Anthropic from "@anthropic-ai/sdk";
import { CATEGORY_CODES } from "@esg/factors/taxonomy";
import { z } from "zod";
import { amountBand, cleanDescription } from "./clean";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "./prompt";
import type { TransactionInput } from "./types";

export const MODEL = "claude-opus-5-5";
const CHUNK = 50;
const CONCURRENCY = 3;

export interface AiAnswer {
  categoryCode: string;
  confidence: number;
  reason: string;
}

export interface AiCategorizer {
  readonly model: string;
  readonly promptVersion: string;
  /** Answers keyed by transaction id. Missing ids could not be decided (they go to review). */
  categorize(
    items: readonly TransactionInput[],
    locale: "bg" | "en",
  ): Promise<Map<string, AiAnswer>>;
}

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          category_code: { type: "string", enum: CATEGORY_CODES },
          confidence: { type: "number" },
          reason: { type: "string" },
        },
        required: ["key", "category_code", "confidence", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["results"],
  additionalProperties: false,
} as const;

const answerSchema = z.object({
  results: z.array(
    z.object({
      key: z.string(),
      category_code: z.enum(CATEGORY_CODES as [string, ...string[]]),
      confidence: z.number(),
      reason: z.string(),
    }),
  ),
});

/** What leaves our servers for one payment: no ids, IBANs, exact amounts or dates. */
export function toPromptRow(t: TransactionInput, key: string) {
  return {
    key,
    direction: t.direction,
    amount_band: amountBand(t.amount),
    currency: t.currency,
    description: cleanDescription(t.description),
    counterparty: t.counterpartyNorm ?? "",
    ...(t.mcc ? { mcc: t.mcc } : {}),
  };
}

/** Parses and checks one answer. Returns null when it is not usable. */
export function parseAnswer(text: string): z.infer<typeof answerSchema> | null {
  try {
    const parsed = answerSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The Claude categoriser. Pass a client built with `new Anthropic()`; it reads the key from
 * ANTHROPIC_API_KEY. Refusals are handled server-side with a fallback model; anything still
 * refused, cut off or malformed is retried once and then left for a person.
 */
export function createClaudeCategorizer(client: Anthropic): AiCategorizer {
  async function ask(rows: ReturnType<typeof toPromptRow>[], locale: "bg" | "en") {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>,
        },
      },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: `Write each reason in ${locale === "bg" ? "Bulgarian" : "English"}.\n${JSON.stringify(rows)}`,
        },
      ],
    });
    if (response.stop_reason !== "end_turn") return null;
    const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return parseAnswer(text);
  }

  async function chunk(items: readonly TransactionInput[], locale: "bg" | "en") {
    const byKey = new Map(items.map((t, i) => [`t${i + 1}`, t]));
    const rows = [...byKey].map(([key, t]) => toPromptRow(t, key));
    const answers = new Map<string, AiAnswer>();
    for (let attempt = 0; attempt < 2 && answers.size < items.length; attempt++) {
      let parsed: z.infer<typeof answerSchema> | null = null;
      try {
        parsed = await ask(
          rows.filter((r) => !answers.has(byKey.get(r.key)!.id)),
          locale,
        );
      } catch (error) {
        // Authentication and bad requests will not get better on a retry.
        if (
          error instanceof Anthropic.AuthenticationError ||
          error instanceof Anthropic.BadRequestError
        ) {
          throw error;
        }
      }
      for (const r of parsed?.results ?? []) {
        const t = byKey.get(r.key);
        if (!t || answers.has(t.id)) continue;
        answers.set(t.id, {
          categoryCode: r.category_code,
          confidence: Math.min(1, Math.max(0, r.confidence)),
          reason: r.reason.slice(0, 300),
        });
      }
    }
    return answers;
  }

  return {
    model: MODEL,
    promptVersion: PROMPT_VERSION,
    async categorize(items, locale) {
      const chunks: TransactionInput[][] = [];
      for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));
      const result = new Map<string, AiAnswer>();
      for (let i = 0; i < chunks.length; i += CONCURRENCY) {
        const done = await Promise.all(
          chunks.slice(i, i + CONCURRENCY).map((c) => chunk(c, locale)),
        );
        for (const m of done) for (const [k, v] of m) result.set(k, v);
      }
      return result;
    },
  };
}
