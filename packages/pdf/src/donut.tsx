/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
import * as html from "./html";
import type { Html } from "./html";

// Local bindings (not imports) so compilers never drop them: the JSX pragma above uses them.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { h } = html;

// A plain SVG ring chart for print: no JavaScript, so it is ready the moment the page loads.

export interface DonutSlice {
  key: string;
  value: number;
  color: string;
}

export function StaticDonut({
  slices,
  size = 150,
  thickness = 26,
  gap = 2,
  children,
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  /** Surface-coloured gap between slices, in px along the ring. */
  gap?: number;
  children?: unknown;
}): Html {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = slices.reduce((a, s) => a + Math.max(s.value, 0), 0);
  const shown = slices.filter((s) => s.value > 0);
  let offset = 0;
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {total > 0 ? (
            shown.map((s) => {
              const len = (s.value / total) * c;
              const drawn = shown.length > 1 ? Math.max(len - gap, 0.5) : len;
              const el = (
                <circle
                  key={s.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${drawn} ${c - drawn}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })
          ) : (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#e7e7e7"
              strokeWidth={thickness}
            />
          )}
        </g>
      </svg>
      <div className="donut-centre">{children}</div>
    </div>
  );
}
