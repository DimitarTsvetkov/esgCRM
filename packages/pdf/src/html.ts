// A tiny JSX-to-string runtime for the print template. Next.js does not allow react-dom/server
// in app code, and the passport needs no interactivity, so JSX here builds escaped HTML directly.

export class Html {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

type Child = Html | string | number | boolean | null | undefined | Child[];
type Props = Record<string, unknown> & { children?: Child };
type Component = (props: Props) => Html;

const VOID = new Set(["br", "hr", "img", "input", "link", "meta"]);
// SVG attributes whose camelCase is the real name.
const KEEP_CASE = new Set(["viewBox", "preserveAspectRatio"]);
// Style numbers without a unit.
const UNITLESS = new Set(["opacity", "flex", "fontWeight", "lineHeight", "zIndex"]);

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function styleText(style: Record<string, unknown>): string {
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([k, v]) => `${kebab(k)}:${typeof v === "number" && !UNITLESS.has(k) ? `${v}px` : String(v)}`,
    )
    .join(";");
}

function renderChild(child: Child): string {
  if (child === null || child === undefined || typeof child === "boolean") return "";
  if (Array.isArray(child)) return child.map(renderChild).join("");
  if (child instanceof Html) return child.value;
  return escapeHtml(String(child));
}

export function h(tag: string | Component, props: Props | null, ...children: Child[]): Html {
  const all: Props = { ...(props ?? {}) };
  if (children.length > 0) all.children = children.length === 1 ? children[0] : children;
  if (typeof tag === "function") return tag(all);
  let attrs = "";
  for (const [key, value] of Object.entries(all)) {
    if (
      key === "children" ||
      key === "key" ||
      key === "dangerouslySetInnerHTML" ||
      key === "__source" ||
      key === "__self"
    )
      continue;
    if (value === undefined || value === null || value === false) continue;
    const name =
      key === "className" ? "class" : KEEP_CASE.has(key) || key.includes("-") ? key : kebab(key);
    if (value === true) {
      attrs += ` ${name}`;
      continue;
    }
    const text = key === "style" ? styleText(value as Record<string, unknown>) : String(value);
    attrs += ` ${name}="${escapeHtml(text)}"`;
  }
  if (VOID.has(tag)) return new Html(`<${tag}${attrs}>`);
  const raw = all.dangerouslySetInnerHTML as { __html: string } | undefined;
  const inner = raw ? raw.__html : renderChild(all.children);
  return new Html(`<${tag}${attrs}>${inner}</${tag}>`);
}

export function Fragment(props: Props): Html {
  return new Html(renderChild(props.children));
}

// Types for the print template's JSX (classic runtime, factory h). Elements are Html strings.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    type Element = Html;
    interface IntrinsicElements {
      [tag: string]: Record<string, unknown>;
    }
    interface ElementChildrenAttribute {
      children: unknown;
    }
  }
}
