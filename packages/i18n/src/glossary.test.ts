import { describe, expect, it } from "vitest";
import bg from "../messages/bg.json";
import en from "../messages/en.json";
import { checkAgainstGlossary, flattenMessages, loadGlossary } from "./glossary";
import { collectUsage, isUsed } from "./usage";

const glossary = loadGlossary();

describe("glossary", () => {
  it("has a BG and EN term for every entry", () => {
    expect(glossary.terms.length).toBeGreaterThan(50);
    for (const term of glossary.terms) {
      expect(term.en.trim(), JSON.stringify(term)).not.toBe("");
      expect(term.bg.trim(), JSON.stringify(term)).not.toBe("");
    }
  });

  it("is respected by the message catalogues", () => {
    expect(checkAgainstGlossary(glossary, "bg", flattenMessages(bg))).toEqual([]);
    expect(checkAgainstGlossary(glossary, "en", flattenMessages(en))).toEqual([]);
  });

  it("catches discouraged spellings", () => {
    const issues = checkAgainstGlossary(glossary, "bg", { "x.y": "Качени са 12 транзакции." });
    expect(issues).toEqual([{ locale: "bg", key: "x.y", found: "транзакци", use: "Трансакции" }]);
  });

  it("catches forbidden claims in both languages", () => {
    expect(checkAgainstGlossary(glossary, "en", { a: "Your Certified ESG Passport" })).toHaveLength(
      1,
    );
    expect(
      checkAgainstGlossary(glossary, "bg", { a: "Фирмата е въглеродно неутрална" }),
    ).toHaveLength(1);
  });
});

describe("key usage", () => {
  const usage = collectUsage([
    `const t = useTranslations("team");
     t("title"); t(\`roleHelp.\${r}\`);
     const tErrors = await getTranslations({ locale, namespace: "errors" }); tErrors(state.error);`,
    `t(l, "auth.email"); t(l, \`roles.\${r}\`)`,
  ]);

  it("understands namespaces, computed keys and stories", () => {
    expect(isUsed("team.title", usage)).toBe(true);
    expect(isUsed("team.roleHelp.admin", usage)).toBe(true);
    expect(isUsed("errors.auth.invalidCredentials", usage)).toBe(true);
    expect(isUsed("auth.email", usage)).toBe(true);
    expect(isUsed("roles.owner", usage)).toBe(true);
    expect(isUsed("team.subtitle", usage)).toBe(false);
  });
});
