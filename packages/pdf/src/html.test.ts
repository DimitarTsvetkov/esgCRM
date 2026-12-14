import { describe, expect, it } from "vitest";
import { Fragment, h, Html } from "./html";

describe("html runtime", () => {
  it("escapes text and attributes", () => {
    const out = h("p", { className: "x", title: 'a"b' }, "<script>&");
    expect(out.value).toBe('<p class="x" title="a&quot;b">&lt;script&gt;&amp;</p>');
  });

  it("writes styles, SVG attributes and raw HTML only when asked", () => {
    expect(h("div", { style: { width: 10, background: "#fff", opacity: 0.5 } }).value).toBe(
      '<div style="width:10px;background:#fff;opacity:0.5"></div>',
    );
    expect(h("circle", { strokeWidth: 2, viewBox: "0 0 1 1", "aria-hidden": "true" }).value).toBe(
      '<circle stroke-width="2" viewBox="0 0 1 1" aria-hidden="true"></circle>',
    );
    expect(h("div", { dangerouslySetInnerHTML: { __html: "<svg/>" } }).value).toBe(
      "<div><svg/></div>",
    );
    expect(Fragment({ children: [new Html("<b>"), null, false, 1] }).value).toBe("<b>1");
  });
});
