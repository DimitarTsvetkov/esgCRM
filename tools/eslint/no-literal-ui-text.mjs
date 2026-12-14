// ESLint rule: user-visible text in JSX must come from the message catalogues (next-intl), never be
// typed straight into a component. Flags letters (Latin or Cyrillic) in JSX text, in {"string"}
// children, and in attributes people see or hear: title, alt, placeholder, aria-label, aria-description.
// Units and codes without letters (€, %, 12, —) are allowed.

const VISIBLE_ATTRIBUTES = new Set([
  "title",
  "alt",
  "placeholder",
  "aria-label",
  "aria-description",
  "label",
]);
const HAS_LETTERS = /[A-Za-zА-Яа-яЁё]/;

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: { description: "Disallow untranslated, user-visible text in JSX" },
    schema: [],
    messages: {
      literal:
        'Untranslated text "{{text}}". Add a key to packages/i18n/messages/bg.json and en.json and use t("…").',
    },
  },
  create(context) {
    const report = (node, text) =>
      context.report({ node, messageId: "literal", data: { text: text.trim().slice(0, 40) } });

    const checkExpression = (node) => {
      if (!node) return;
      if (
        node.type === "Literal" &&
        typeof node.value === "string" &&
        HAS_LETTERS.test(node.value)
      ) {
        report(node, node.value);
      } else if (node.type === "TemplateLiteral") {
        for (const q of node.quasis)
          if (HAS_LETTERS.test(q.value.cooked ?? "")) report(node, q.value.cooked);
      } else if (node.type === "ConditionalExpression") {
        checkExpression(node.consequent);
        checkExpression(node.alternate);
      } else if (node.type === "LogicalExpression") {
        checkExpression(node.right);
      }
    };

    return {
      JSXText(node) {
        if (HAS_LETTERS.test(node.value)) report(node, node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent?.type === "JSXElement" || node.parent?.type === "JSXFragment") {
          checkExpression(node.expression);
        }
      },
      JSXAttribute(node) {
        const name = typeof node.name.name === "string" ? node.name.name : "";
        if (!VISIBLE_ATTRIBUTES.has(name) || !node.value) return;
        if (node.value.type === "Literal") checkExpression(node.value);
        else if (node.value.type === "JSXExpressionContainer")
          checkExpression(node.value.expression);
      },
    };
  },
};
