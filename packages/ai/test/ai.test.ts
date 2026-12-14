import type Anthropic from "@anthropic-ai/sdk";
import { CATEGORY_CODES } from "@esg/factors/taxonomy";
import { describe, expect, it, vi } from "vitest";
import {
  amountBand,
  applyGlobalRules,
  applyOrgRules,
  categorize,
  cleanDescription,
  createClaudeCategorizer,
  GLOBAL_RULES,
  type AiCategorizer,
  type TransactionInput,
} from "../src/index";
import { SYSTEM_PROMPT } from "../src/prompt";

let n = 0;
const tx = (description: string, extra: Partial<TransactionInput> = {}): TransactionInput => ({
  id: `id-${++n}`,
  bookedAt: "2026-03-02",
  amount: "120.50",
  currency: "EUR",
  direction: "out",
  description,
  counterpartyName: null,
  counterpartyNorm: null,
  mcc: null,
  ...extra,
});
const ruleCode = (description: string, extra: Partial<TransactionInput> = {}) =>
  applyGlobalRules(tx(description, extra))?.categoryCode ?? null;

describe("built-in rules", () => {
  it("only use real taxonomy codes", () => {
    for (const r of GLOBAL_RULES) expect(CATEGORY_CODES).toContain(r.code);
  });

  it.each([
    ["Заплати м.03.2026", "excluded.payroll"],
    ["Salary March", "excluded.payroll"],
    ["Вноска НАП ДДС", "excluded.tax"],
    ["Осигуровки ДОО за м.02", "excluded.tax"],
    ["Погасяване на кредит 12/48", "excluded.loan"],
    ["Превод към собствена сметка", "excluded.transfer"],
    ["Фактура 1001 дизелово гориво", "fuel.diesel"],
    ["Гориво A95 карта", "fuel.petrol"],
    ["Автогаз", "fuel.lpg_vehicle"],
    ["Ел. енергия 02.2026 клиентски № 31", "electricity.grid"],
    ["Електроенергия за офиса", "electricity.grid"],
    ["Топлофикация София парно", "heat.district"],
    ["Природен газ м.01", "heat.natural_gas"],
    ["Вода ВиК февруари", "water.supply"],
    ["Хотел Пример 2 нощувки", "travel.hotel"],
    ["Куриерски услуги", "freight.road"],
    ["Наем на офис март", "rent.premises"],
    ["Месечна такса обслужване", "insurance_finance"],
  ])("%s → %s", (text, code) => {
    expect(ruleCode(text)).toBe(code);
  });

  it("don't fire on words that only start the same way", () => {
    expect(ruleCode("Напитки за офиса")).toBeNull(); // not НАП
    expect(ruleCode("Викторина тиймбилдинг")).toBeNull(); // not ВиК
    expect(ruleCode("Плащане по фактура 4471")).toBeNull();
    expect(ruleCode("Бензиностанция №214")).toBeNull(); // station, fuel not stated
  });

  it("treat incoming money as income, whatever the text", () => {
    expect(ruleCode("Плащане по фактура 77", { direction: "in" })).toBe("excluded.income");
  });

  it("prefer the company's own rule", () => {
    const t = tx("Плащане по фактура", { counterpartyName: "„Транс Гориво“ ЕООД" });
    const d = applyOrgRules(t, [
      { id: "r1", counterpartyNorm: "ТРАНС ГОРИВО", categoryCode: "fuel.diesel" },
    ]);
    expect(d).toMatchObject({
      categoryCode: "fuel.diesel",
      source: "rule_org",
      ruleId: "r1",
      confidence: 1,
    });
  });
});

describe("privacy", () => {
  it("masks account, card and long numbers and e-mails", () => {
    expect(cleanDescription("Превод от BG80 BNBG 9661 1020 3456 78 за ivan@example.com")).toBe(
      "Превод от [IBAN] за [email]",
    );
    expect(cleanDescription("POS 4111 1111 1111 1111 Shell")).toBe("POS [card] Shell");
    expect(cleanDescription("Клиентски № 3100000000")).toBe("Клиентски № [number]");
  });
  it("sends amount bands, not amounts", () => {
    expect(amountBand("3.60")).toBe("0-10");
    expect(amountBand("412.37")).toBe("100-500");
    expect(amountBand("250000")).toBe("100000+");
  });
  it("keeps the system prompt free of anything that changes between requests", () => {
    expect(SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    for (const code of CATEGORY_CODES) expect(SYSTEM_PROMPT).toContain(code);
  });
});

/** A fake Anthropic client that answers from a function. */
function fakeClient(reply: (body: Record<string, unknown>) => object) {
  const create = vi.fn(async (body: Record<string, unknown>) => reply(body));
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create };
}
const textReply = (text: string, stop_reason = "end_turn") => ({
  stop_reason,
  content: [{ type: "text", text }],
});
const keysOf = (body: Record<string, unknown>) => {
  const msg = (body.messages as { content: string }[])[0]!.content;
  return (JSON.parse(msg.slice(msg.indexOf("\n") + 1)) as { key: string }[]).map((r) => r.key);
};

describe("Claude categoriser", () => {
  it("sends a cached system prompt, a schema with the taxonomy, and no private data", async () => {
    const { client, create } = fakeClient((body) =>
      textReply(
        JSON.stringify({
          results: keysOf(body).map((key) => ({
            key,
            category_code: "services.telecom",
            confidence: 0.93,
            reason: "Мобилни услуги",
          })),
        }),
      ),
    );
    const ai = createClaudeCategorizer(client);
    const t = tx("Мобилни услуги BG80BNBG96611020345678", { counterpartyNorm: "ТЕЛЕКОМ ПРИМЕР" });
    const answers = await ai.categorize([t], "bg");
    expect(answers.get(t.id)).toEqual({
      categoryCode: "services.telecom",
      confidence: 0.93,
      reason: "Мобилни услуги",
    });

    const body = create.mock.calls[0]![0];
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.fallbacks).toBe("default");
    expect(body.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(body.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(JSON.stringify(body.output_config)).toContain('"fuel.diesel"');
    expect((body.system as { cache_control?: unknown }[])[0]!.cache_control).toEqual({
      type: "ephemeral",
    });
    const sent = JSON.stringify(body.messages);
    expect(sent).not.toContain("BG80BNBG");
    expect(sent).not.toContain(t.id);
    expect(sent).not.toContain("120.50");
    expect(sent).toContain("Bulgarian");
  });

  it("retries once on a refusal or bad JSON, then gives up on what is left", async () => {
    let calls = 0;
    const { client, create } = fakeClient(() => {
      calls++;
      return calls === 1 ? textReply("", "refusal") : textReply("not json");
    });
    const answers = await createClaudeCategorizer(client).categorize([tx("x")], "en");
    expect(answers.size).toBe(0);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("asks again only for the payments it did not answer", async () => {
    const { client, create } = fakeClient((body) => {
      const keys = keysOf(body);
      return textReply(
        JSON.stringify({
          results: [
            { key: keys[0], category_code: "goods.office", confidence: 0.9, reason: "Office" },
          ],
        }),
      );
    });
    const items = [tx("a"), tx("b")];
    const answers = await createClaudeCategorizer(client).categorize(items, "en");
    expect(answers.size).toBe(2);
    expect(keysOf(create.mock.calls[1]![0])).toHaveLength(1);
  });

  it("splits large batches into requests of 50", async () => {
    const { client, create } = fakeClient((body) =>
      textReply(
        JSON.stringify({
          results: keysOf(body).map((key) => ({
            key,
            category_code: "unknown",
            confidence: 0.2,
            reason: "?",
          })),
        }),
      ),
    );
    await createClaudeCategorizer(client).categorize(
      Array.from({ length: 120 }, (_, i) => tx(`p${i}`)),
      "en",
    );
    expect(create).toHaveBeenCalledTimes(3);
  });
});

describe("pipeline", () => {
  const fakeAi = (answer: { categoryCode: string; confidence: number }): AiCategorizer => ({
    model: "test-model",
    promptVersion: "test-v",
    categorize: async (items) => new Map(items.map((t) => [t.id, { ...answer, reason: "r" }])),
  });

  it("uses rules first and Claude only for the rest", async () => {
    const ai = fakeAi({ categoryCode: "goods.office", confidence: 0.9 });
    const spy = vi.spyOn(ai, "categorize");
    const items = [tx("Заплати"), tx("Тонер и хартия")];
    const { decisions } = await categorize(items, { orgRules: [], ai, locale: "bg" });
    expect(decisions.map((d) => [d.categoryCode, d.source, d.status])).toEqual([
      ["excluded.payroll", "rule_global", "auto"],
      ["goods.office", "ai", "auto"],
    ]);
    expect(spy.mock.calls[0]![0]).toHaveLength(1);
  });

  it("sends unsure answers to review", async () => {
    const { decisions } = await categorize([tx("Плащане")], {
      orgRules: [],
      ai: fakeAi({ categoryCode: "goods.office", confidence: 0.6 }),
      locale: "bg",
    });
    expect(decisions[0]).toMatchObject({ status: "needs_review", categoryCode: "goods.office" });
  });

  it("without Claude, or when Claude fails, everything undecided waits for a person", async () => {
    const none = await categorize([tx("Плащане")], { orgRules: [], ai: null, locale: "bg" });
    expect(none.decisions[0]).toMatchObject({
      categoryCode: "unknown",
      status: "needs_review",
      model: null,
    });
    const broken: AiCategorizer = {
      model: "m",
      promptVersion: "v",
      categorize: () => Promise.reject(new Error("down")),
    };
    const failed = await categorize([tx("Плащане")], { orgRules: [], ai: broken, locale: "bg" });
    expect(failed.aiError).toBeInstanceOf(Error);
    expect(failed.decisions[0]).toMatchObject({ categoryCode: "unknown", status: "needs_review" });
  });
});
