import { describe, expect, it } from "vitest";
import { fillPlaceholders, missingLegalValues, parseInline, parseLegal } from "./legal-core";

describe("legal texts", () => {
  it("parses headings, paragraphs and lists", () => {
    const blocks = parseLegal(
      "## 1. Общи\n\nПърви ред\nвтори ред\n\n- едно\n- **две**\n\n### Под\nтекст",
    );
    expect(blocks.map((b) => b.kind)).toEqual(["h2", "p", "ul", "h3", "p"]);
    expect(blocks[0]).toMatchObject({ id: "общи" });
    expect(blocks[1]).toEqual({
      kind: "p",
      parts: [{ kind: "text", text: "Първи ред втори ред" }],
    });
  });
  it("keeps only safe links", () => {
    expect(
      parseInline("[a](/bg/legal/dpa) [b](javascript:void) [c](mailto:x@example.com)"),
    ).toEqual([
      { kind: "link", text: "a", href: "/bg/legal/dpa" },
      { kind: "text", text: " " },
      { kind: "text", text: "b" },
      { kind: "text", text: " " },
      { kind: "link", text: "c", href: "mailto:x@example.com" },
    ]);
  });
  it("fills placeholders and shows missing ones", () => {
    expect(
      fillPlaceholders("{{OPERATOR_NAME}}, {{CONTACT_EMAIL}}", { OPERATOR_NAME: "ЕСГ ЕООД" }),
    ).toBe("ЕСГ ЕООД, [CONTACT_EMAIL]");
    expect(missingLegalValues({ SELLER_NAME: "x", SELLER_EIK: " " })).toEqual([
      "OPERATOR_EIK",
      "OPERATOR_ADDRESS",
      "CONTACT_EMAIL",
    ]);
  });
});
