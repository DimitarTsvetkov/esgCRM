import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import rule from "./no-literal-ui-text.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("no-literal-ui-text", rule, {
  valid: [
    'const a = <p>{t("team.title")}</p>;',
    "const a = <p>{count} €</p>;",
    'const a = <p className="text-secondary">{t("x")}</p>;',
    'const a = <button aria-label={t("app.shell.openMenu")} />;',
    "const a = <span>— · %</span>;",
    'const a = <input type="email" name="email" />;',
  ],
  invalid: [
    { code: "const a = <p>Hello</p>;", errors: 1 },
    { code: "const a = <p>Здравейте</p>;", errors: 1 },
    { code: 'const a = <p>{"Save"}</p>;', errors: 1 },
    { code: 'const a = <button aria-label="Close" />;', errors: 1 },
    { code: 'const a = <img alt="Logo" />;', errors: 1 },
    { code: 'const a = <p>{ok ? "Yes" : t("no")}</p>;', errors: 1 },
    { code: "const a = <p>{`Hi ${name}`}</p>;", errors: 1 },
  ],
});
