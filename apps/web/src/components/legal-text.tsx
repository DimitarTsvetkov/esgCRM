import type { Block, Inline } from "@/lib/legal-core";

function Parts({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "strong" ? (
          <strong key={i}>{p.text}</strong>
        ) : p.kind === "link" ? (
          <a key={i} href={p.href} className="text-brand-700 underline underline-offset-4">
            {p.text}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** Renders a legal text parsed by parseLegal. */
export function LegalText({ blocks }: { blocks: Block[] }) {
  return (
    <div className="flex flex-col gap-3 leading-relaxed">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h2":
            return (
              <h2 key={i} id={b.id} className="mt-4 text-lg font-semibold">
                {b.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} className="mt-2 font-semibold">
                {b.text}
              </h3>
            );
          case "p":
            return (
              <p key={i}>
                <Parts parts={b.parts} />
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="flex list-disc flex-col gap-1 pl-6">
                {b.items.map((item, j) => (
                  <li key={j}>
                    <Parts parts={item} />
                  </li>
                ))}
              </ul>
            );
        }
      })}
    </div>
  );
}
