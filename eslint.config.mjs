import js from "@eslint/js";
import tseslint from "typescript-eslint";
import noLiteralUiText from "./tools/eslint/no-literal-ui-text.mjs";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/dist/**",
      "**/coverage/**",
      "**/storybook-static/**",
      "**/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Every visible string goes through i18n (CLAUDE.md rule 5).
    files: ["apps/web/src/**/*.tsx", "packages/ui/src/components/**/*.tsx"],
    plugins: { esg: { rules: { "no-literal-ui-text": noLiteralUiText } } },
    rules: { "esg/no-literal-ui-text": "error" },
  },
);
