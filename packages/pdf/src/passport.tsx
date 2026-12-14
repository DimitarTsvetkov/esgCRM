/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// The ESG Passport, two A4 pages, rendered from the snapshot alone (never from live tables).
import {
  formatDate,
  formatEmissions,
  formatEnergy,
  formatMoney,
  formatNumber,
  formatPercent,
  type Locale,
} from "@esg/i18n";
import { VS_2026, label } from "@esg/catalogue";
import { StaticDonut } from "./donut";
import { fontFaces } from "./fonts";
import * as html from "./html";
import { t } from "./messages";
import type { PassportSnapshot, SnapshotFact, SnapshotPlan } from "./snapshot";

// Local bindings (not imports) so compilers never drop them: the JSX pragma above uses them.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { h, Fragment } = html;

export type ReportStatus = "issued" | "superseded" | "revoked" | "expired";

export interface PassportOptions {
  locale: Locale;
  /** Public verify page for this code, e.g. https://app.example/bg/v/7K3M-Q9TX-4HDE */
  verifyUrl: string;
  /** Shown in the verify text: where to type a code by hand. */
  verifyHost: string;
  /** QR code as an SVG string (see qrSvg). */
  qrSvg: string;
  hash: string;
  /** Anything but "issued" prints a banner across the top of both pages. */
  status?: ReportStatus;
}

// Scope colours: the same steps as the app's light theme (--data-1..3).
const SCOPE = { 1: "#257de0", 2: "#f47230", 3: "#00b894" } as const;
const QUALITY = { activity: "#1b64be", spend: "#84b9f3" } as const;
const OTHER = "#858b88";

const PILLAR_COLOR = { E: "#08701a", S: "#257de0", G: "#6b4fbb" } as const;

export function factText(f: SnapshotFact, l: Locale): string {
  const n = (opts = {}) => formatNumber(f.value, l, { maximumFractionDigits: 1, ...opts });
  switch (f.format) {
    case "percent":
      return formatPercent(Number(f.value) / 100, l, { maximumFractionDigits: 1 });
    case "mwh":
      return `${n()}\u00a0MWh`;
    case "m3":
      return `${n({ maximumFractionDigits: 0 })}\u00a0m³`;
    case "t":
      return `${n({ maximumFractionDigits: 2 })}\u00a0t`;
    case "h":
      return `${n()}\u00a0${t(l, "passport.esg.hours")}`;
    case "eur":
      return formatMoney(f.value, l);
    case "yesno":
      return t(l, `vsmeReport.yesno.${f.value === "yes" ? "yes" : "no"}`);
    default:
      return n();
  }
}

const B2_ROWS = VS_2026.sections
  .find((x) => x.code === "B2")!
  .datapoints.find((d) => d.code === "B2.topics")!.rows!;

/** Page 2 of a schema 2 passport: ESG score, highlights by pillar, policies and certifications. */
function EsgBlock({ snapshot: s, l }: { snapshot: PassportSnapshot; l: Locale }) {
  const p = (key: string, values?: Record<string, string | number>) =>
    t(l, `passport.${key}`, values);
  const esg = s.esg!;
  const score = s.score ?? null;
  const shown = score && !score.preliminary && score.total !== null && score.band !== null;
  const pillars = [
    { key: "E" as const, facts: esg.environment },
    { key: "S" as const, facts: esg.social },
    { key: "G" as const, facts: esg.governance },
  ];
  return (
    <>
      <p className="subtitle">{p("esg.subtitle")}</p>
      <div className="block score-block">
        <h2>{p("esg.score.title")}</h2>
        {shown ? (
          <div className="score">
            <div className="band">
              <span className="band-letter">{score.band}</span>
              <span className="small muted">{p("esg.score.band")}</span>
            </div>
            <div className="score-detail">
              <p className="score-total">{p("esg.score.total", { score: score.total! })}</p>
              <ul className="pillar-bars">
                {pillars.map((x) => {
                  const value = score.pillars[x.key];
                  return (
                    <li key={x.key}>
                      <span>{p(`esg.pillars.${x.key}`)}</span>
                      <span className="bar-track">
                        <span
                          className="bar"
                          style={{ width: `${value ?? 0}%`, background: PILLAR_COLOR[x.key] }}
                        />
                      </span>
                      <span className="muted">{value === null ? p("esg.noData") : value}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="small muted">
                {p("esg.score.note", {
                  methodology: score.methodologyVersion,
                  percent: score.completenessPercent,
                })}
              </p>
            </div>
          </div>
        ) : (
          <p>{p("esg.score.notShown", { percent: score?.completenessPercent ?? 0 })}</p>
        )}
      </div>
      <div className="pillars">
        {pillars.map((x) => (
          <div key={x.key} className="pillar">
            <h3 style={{ color: PILLAR_COLOR[x.key] }}>{p(`esg.pillars.${x.key}`)}</h3>
            {x.facts.length === 0 ? (
              <p className="small muted">{p("esg.noAnswers")}</p>
            ) : (
              <dl className="facts">
                {x.facts.map((f) => (
                  <div key={f.key}>
                    <dt>{p(`esg.facts.${f.key}`)}</dt>
                    <dd>{factText(f, l)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))}
      </div>
      <div className="two">
        <div className="block">
          <h2>{p("esg.policies.title")}</h2>
          {esg.policies.length === 0 ? (
            <p className="small muted">{p("esg.policies.none")}</p>
          ) : (
            <ul className="plain">
              {esg.policies.map((x) => {
                const row = B2_ROWS.find((r) => r.key === x.topic);
                return (
                  <li key={x.topic}>
                    {row ? label(row, l) : x.topic}
                    {x.public ? <span className="muted"> · {p("esg.policies.public")}</span> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="block">
          <h2>{p("esg.labels.title")}</h2>
          {esg.certifications.length === 0 ? (
            <p className="small muted">{p("esg.labels.none")}</p>
          ) : (
            <ul className="plain">
              {esg.certifications.map((c, i) => (
                <li key={i}>
                  {c.name}
                  {c.issuer || c.date ? (
                    <span className="muted">
                      {" "}
                      · {[c.issuer, c.date].filter(Boolean).join(", ")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {s.plan ? <PlanBlock plan={s.plan} l={l} /> : null}
      <p className="small muted">{p("esg.source")}</p>
    </>
  );
}

/** The reduction plan as frozen at issue time: active targets and completed actions. */
function PlanBlock({ plan, l }: { plan: SnapshotPlan; l: Locale }) {
  const p = (key: string, values?: Record<string, string | number>) =>
    t(l, `passport.esg.plan.${key}`, values);
  const small = plan.targets.every((x) => Number(x.baseKg) < 10_000);
  const em = (kg: string) =>
    formatEmissions(kg, l, small ? { unit: "kg", maximumFractionDigits: 0 } : {});
  const titleOf = (a: SnapshotPlan["done"][number]) => {
    if (!a.libraryKey) return a.title;
    try {
      return t(l, `plan.library.${a.libraryKey}.title`);
    } catch {
      return a.title;
    }
  };
  return (
    <div className="block plan-block">
      <h2>{p("title")}</h2>
      {plan.targets.length === 0 ? (
        <p className="small muted">{p("noTarget")}</p>
      ) : (
        <ul className="plain">
          {plan.targets.map((x) => (
            <li key={x.scope}>
              {p("target", {
                pct: formatPercent(Number(x.reductionPct) / 100, l),
                scope: t(l, `plan.target.scopes.${x.scope}`),
                year: x.targetYear,
                base: x.baseYear,
                baseKg: em(x.baseKg),
              })}
            </li>
          ))}
        </ul>
      )}
      <h3>{p("done")}</h3>
      {plan.done.length === 0 ? (
        <p className="small muted">{p("noneDone")}</p>
      ) : (
        <ul className="plain">
          {plan.done.map((a, i) => (
            <li key={i}>
              {titleOf(a)}
              <span className="muted"> · {formatDate(a.completedAt, l)}</span>
            </li>
          ))}
        </ul>
      )}
      {plan.inProgress > 0 ? (
        <p className="small">{p("inProgress", { count: plan.inProgress })}</p>
      ) : null}
      <p className="small muted">{p("note")}</p>
    </div>
  );
}

function Passport({
  snapshot: s,
  options: o,
}: {
  snapshot: PassportSnapshot;
  options: PassportOptions;
}) {
  const l = o.locale;
  const p = (key: string, values?: Record<string, string | number>) =>
    t(l, `passport.${key}`, values);
  const total = Number(s.totals.totalKg);
  // Under 10 t, kilograms read better than "0,1 t".
  const unit = total < 10_000 ? "kg" : "t";
  const em = (kg: string | number) =>
    formatEmissions(kg, l, unit === "kg" ? { unit: "kg", maximumFractionDigits: 0 } : {});
  // The ring centre puts the number and its unit on two lines (the number may hold a no-break space).
  const totalText = em(s.totals.totalKg);
  const share = (kg: string | number, of: number) =>
    formatPercent(of > 0 ? Number(kg) / of : 0, l, { maximumFractionDigits: 0 });
  const year = Number(s.period.from.slice(0, 4));
  const period =
    s.period.from.endsWith("-01-01") && s.period.to === `${year}-12-31`
      ? String(year)
      : `${formatDate(s.period.from, l)} – ${formatDate(s.period.to, l)}`;

  let change: string | null = null;
  if (s.previous && Number(s.previous.totalKg) > 0) {
    const ratio = (total - Number(s.previous.totalKg)) / Number(s.previous.totalKg);
    const sign = ratio > 0.0005 ? "+" : ratio < -0.0005 ? "−" : "";
    change = p("kpi.change", {
      change: `${sign}${formatPercent(Math.abs(ratio), l, { maximumFractionDigits: 0 })}`,
      year: s.previous.year,
    });
  }
  const scopes = [
    { scope: 1 as const, kg: s.totals.scope1Kg },
    { scope: 2 as const, kg: s.totals.scope2LocationKg },
    { scope: 3 as const, kg: s.totals.scope3Kg },
  ];
  const maxCategory = Math.max(...s.topCategories.map((c) => Number(c.kg)), 0);
  const categoryTotal = s.topCategories.reduce((a, c) => a + Number(c.kg), 0);
  const quality = [
    { key: "activity" as const, kg: Number(s.quality.activityKg) },
    { key: "spend" as const, kg: Number(s.quality.spendKg) },
  ];
  const qualityTotal = quality[0]!.kg + quality[1]!.kg;
  const lines = s.completeness.counted + s.completeness.notCounted;
  const hasEsg = s.schema >= 2 && s.esg !== undefined;
  const pages = hasEsg ? 3 : 2;
  const banner =
    o.status && o.status !== "issued" ? (
      <div className="banner">{p(`status.${o.status}`)}</div>
    ) : null;

  const header = (
    <header className="head">
      <div>
        <p className="eyebrow">{p("title")}</p>
        <h1 className={s.company.legalName.length > 60 ? "long" : undefined}>
          {s.company.legalName}
        </h1>
        <p className="muted">
          {s.company.eik ? `${p("eik")} ${s.company.eik}` : null}
          {s.company.eik && s.company.naceCode ? " · " : null}
          {s.company.naceCode ? `${p("nace")} ${s.company.naceCode}` : null}
        </p>
      </div>
      <dl className="head-meta">
        <div>
          <dt>{p("period")}</dt>
          <dd>{period}</dd>
        </div>
        <div>
          <dt>{p("issued")}</dt>
          <dd>{formatDate(s.issue.issuedAt, l)}</dd>
        </div>
        <div>
          <dt>{p("validUntil")}</dt>
          <dd>{formatDate(s.issue.validUntil, l)}</dd>
        </div>
      </dl>
    </header>
  );
  const footer = (page: number) => (
    <footer className="foot">
      <span>
        {p("title")} · {s.company.legalName} · {period} ·{" "}
        {p("version", { version: s.issue.version })}
      </span>
      <span>
        {s.issue.verifyCode} · {p("page", { page, pages })}
      </span>
    </footer>
  );

  return (
    <>
      <section className="page">
        {banner}
        {header}
        <p className="subtitle">{p("subtitle")}</p>
        <div className="kpis">
          <div className="kpi kpi-main">
            <p className="kpi-label">{p("kpi.total")}</p>
            <p className="kpi-value">{em(s.totals.totalKg)}</p>
            {change ? <p className="kpi-note">{change}</p> : null}
          </div>
          <div className="kpi">
            <p className="kpi-label">{p("kpi.perEmployee")}</p>
            <p className="kpi-value">
              {s.intensity.perEmployeeKg ? em(s.intensity.perEmployeeKg) : p("kpi.notAvailable")}
            </p>
          </div>
          <div className="kpi">
            <p className="kpi-label">{p("kpi.perRevenue")}</p>
            <p className="kpi-value">
              {s.intensity.perMillionEurKg
                ? em(s.intensity.perMillionEurKg)
                : p("kpi.notAvailable")}
            </p>
          </div>
          <div className="kpi">
            <p className="kpi-label">{p("kpi.electricity")}</p>
            <p className="kpi-value">
              {s.electricityKwh ? formatEnergy(s.electricityKwh, l) : p("kpi.notAvailable")}
            </p>
          </div>
        </div>

        <div className="block">
          <h2>{p("scopes.title")}</h2>
          <div className="scopes">
            <StaticDonut
              size={130}
              thickness={22}
              slices={scopes.map((x) => ({
                key: String(x.scope),
                value: Number(x.kg),
                color: SCOPE[x.scope],
              }))}
            >
              <span className="muted small">{p("scopes.total")}</span>
              <strong>{totalText.slice(0, totalText.lastIndexOf("\u00a0"))}</strong>
              <span className="small">{totalText.slice(totalText.lastIndexOf("\u00a0") + 1)}</span>
            </StaticDonut>
            <ul className="legend">
              {scopes.map((x) => (
                <li key={x.scope}>
                  <span className="swatch" style={{ background: SCOPE[x.scope] }} />
                  <span className="legend-label">{p(`scopes.scope${x.scope}`)}</span>
                  <span className="legend-value">
                    {em(x.kg)} · {share(x.kg, total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="block">
          <h2>{p("categories.title")}</h2>
          <ol className="bars">
            {s.topCategories.map((c) => (
              <li key={c.code ?? "other"}>
                <span className="bar-label">
                  {c.code === null ? p("categories.other") : l === "bg" ? c.nameBg : c.nameEn}
                </span>
                <span className="bar-track">
                  <span
                    className="bar"
                    style={{
                      width: `${maxCategory > 0 ? Math.max((Number(c.kg) / maxCategory) * 100, 0.5) : 0}%`,
                      background: c.scope ? SCOPE[c.scope] : OTHER,
                    }}
                  />
                </span>
                <span className="muted bar-value">
                  {em(c.kg)} · {share(c.kg, categoryTotal)}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="block">
          <h2>{p("quality.title")}</h2>
          <div className="segments">
            {quality
              .filter((q) => q.kg > 0)
              .map((q) => (
                <div
                  key={q.key}
                  className={`segment segment-${q.key}`}
                  style={{ width: `${(q.kg / qualityTotal) * 100}%`, background: QUALITY[q.key] }}
                >
                  {q.kg / qualityTotal >= 0.12 ? share(q.kg, qualityTotal) : ""}
                </div>
              ))}
          </div>
          <ul className="legend legend-row">
            {quality.map((q) => (
              <li key={q.key}>
                <span className="swatch" style={{ background: QUALITY[q.key] }} />
                <span className="legend-label">{p(`quality.${q.key}`)}</span>
                <span className="legend-value">
                  {em(q.kg)} · {share(q.kg, qualityTotal)}
                </span>
              </li>
            ))}
          </ul>
          <p className="small">
            {p("quality.counted", {
              counted: formatNumber(s.completeness.counted, l),
              total: formatNumber(lines, l),
            })}{" "}
            {s.completeness.notCounted > 0
              ? p("quality.notCounted", {
                  count: formatNumber(s.completeness.notCounted, l),
                  amount: formatMoney(s.completeness.notCountedEur, l),
                })
              : p("quality.allCounted")}
          </p>
        </div>

        <div className="verify">
          <div className="qr" dangerouslySetInnerHTML={{ __html: o.qrSvg }} />
          <div>
            <h2>{p("verify.title")}</h2>
            <p className="small">{p("verify.text", { url: o.verifyHost })}</p>
            <p className="code-label">{p("verify.code")}</p>
            <p className="code">{s.issue.verifyCode}</p>
          </div>
        </div>
        {footer(1)}
      </section>

      {hasEsg ? (
        <section className="page">
          {banner}
          {header}
          <EsgBlock snapshot={s} l={l} />
          {footer(2)}
        </section>
      ) : null}

      <section className="page">
        {banner}
        {header}
        <div className="block">
          <h2>{p("method.title")}</h2>
          <p>{p("method.coverage")}</p>
          <p>{p("method.standard")}</p>
          <p>{p("method.scope2", { value: em(s.totals.scope2MarketKg) })}</p>
          <p>{p("method.scope3")}</p>
          <h3>{p("method.sources")}</h3>
          <table>
            <thead>
              <tr>
                <th>{p("method.source")}</th>
                <th className="num">{p("method.year")}</th>
              </tr>
            </thead>
            <tbody>
              {s.calculation.factorSets.map((f) => (
                <tr key={f.id}>
                  <td>
                    {f.name} <span className="muted">({f.id})</span>
                  </td>
                  <td className="num">{f.year}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">
            {p("method.engine", {
              engine: s.calculation.engineVersion,
              date: formatDate(s.calculation.calculatedAt, l),
            })}
          </p>
        </div>
        <div className="block disclaimer">
          <h2>{p("disclaimer.title")}</h2>
          <p>{p("disclaimer.text")}</p>
        </div>
        <div className="block">
          <p className="code-label">{p("verify.hash")}</p>
          <p className="hash">{o.hash}</p>
        </div>
        {footer(pages)}
      </section>
    </>
  );
}

const CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Inter Passport", sans-serif; color: #191919; font-size: 9.5pt; line-height: 1.45;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums; }
.page { position: relative; width: 210mm; height: 297mm; padding: 14mm 16mm 20mm; overflow: hidden;
  page-break-after: always; display: flex; flex-direction: column; gap: 5mm; }
.page:last-child { page-break-after: auto; }
h1 { font-size: 17pt; line-height: 1.2; margin: 1mm 0; overflow-wrap: anywhere; }
h1.long { font-size: 13pt; }
h2 { font-size: 10.5pt; margin: 0 0 3mm; }
h3 { font-size: 9.5pt; margin: 4mm 0 2mm; }
p { margin: 0 0 2mm; }
.muted { color: #5f6361; }
.small { font-size: 8.5pt; }
.eyebrow { color: #08701a; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; font-size: 9pt; margin: 0; }
.subtitle { font-weight: 600; margin: -3mm 0 0; color: #5f6361; }
.head { display: flex; justify-content: space-between; gap: 8mm; border-bottom: 1px solid #d6d9d7; padding-bottom: 4mm; }
.head > div { min-width: 0; }
.head-meta { margin: 0; display: grid; grid-template-columns: auto auto; gap: 1mm 4mm; align-content: start; flex-shrink: 0; }
.head-meta div { display: contents; }
.head-meta dt { color: #5f6361; }
.head-meta dd { margin: 0; font-weight: 600; text-align: right; }
.kpis { display: grid; grid-template-columns: 1.3fr 1fr 1fr 1fr; gap: 3mm; }
.kpi { border: 1px solid #d6d9d7; border-radius: 3mm; padding: 3mm 4mm; }
.kpi-main { background: #f2f7f3; border-color: #b9d9c0; }
.kpi-label { color: #5f6361; font-size: 8.5pt; margin: 0 0 1mm; }
.kpi-value { font-size: 13pt; font-weight: 700; margin: 0; }
.kpi-main .kpi-value { font-size: 16pt; }
.kpi-note { font-size: 8.5pt; margin: 1mm 0 0; color: #5f6361; }
.block { break-inside: avoid; }
.scopes { display: flex; align-items: center; gap: 8mm; }
.scopes .legend { flex: 1; gap: 3mm; }
.donut { position: relative; }
.donut-centre { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.donut-centre strong { font-size: 11pt; line-height: 1.2; }
.legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2mm; width: 100%; }
.legend li { display: grid; grid-template-columns: 3mm 1fr auto; gap: 2mm; align-items: baseline; }
.legend-row { flex-direction: row; gap: 8mm; margin-top: 2mm; }
.legend-row li { grid-template-columns: 3mm auto auto; }
.swatch { width: 3mm; height: 3mm; border-radius: .6mm; display: inline-block; }
.legend-value { color: #5f6361; white-space: nowrap; }
.bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2mm; }
.bars li { display: grid; grid-template-columns: 62mm 1fr 34mm; gap: 3mm; align-items: center; }
.bar-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar-track { height: 3.5mm; display: block; }
.bar { height: 100%; display: block; border-radius: 0 1mm 1mm 0; }
.bar-value { text-align: right; white-space: nowrap; }
.segments { display: flex; gap: .6mm; height: 7mm; }
.segment { display: flex; align-items: center; padding: 0 2mm; border-radius: 1mm; font-weight: 700; font-size: 8.5pt; }
.segment-activity { color: #ffffff; }
.segment-spend { color: #0b0b0b; }
.verify { margin-top: auto; display: flex; gap: 6mm; align-items: center; border: 1px solid #d6d9d7; border-radius: 3mm; padding: 4mm; }
.qr { width: 30mm; height: 30mm; flex-shrink: 0; }
.qr svg { width: 100%; height: 100%; }
.code-label { color: #5f6361; font-size: 8.5pt; margin: 2mm 0 0; }
.code { font-size: 15pt; font-weight: 700; letter-spacing: .08em; margin: 0; }
.hash { font-family: ui-monospace, monospace; font-size: 8pt; overflow-wrap: anywhere; margin: 0; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
th, td { text-align: left; padding: 1.5mm 2mm; border-bottom: 1px solid #e7e7e7; vertical-align: top; }
th { color: #5f6361; font-weight: 600; }
.num { text-align: right; }
.disclaimer { background: #f5f5f4; border-radius: 3mm; padding: 4mm; }
.foot { position: absolute; left: 16mm; right: 16mm; bottom: 9mm; display: flex; justify-content: space-between; gap: 6mm;
  font-size: 7.5pt; color: #5f6361; border-top: 1px solid #e7e7e7; padding-top: 2mm; }
.foot span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot span:last-child { white-space: nowrap; }
.score { display: flex; gap: 8mm; align-items: center; }
.band { width: 28mm; height: 28mm; border-radius: 3mm; background: #f2f7f3; border: 1px solid #b9d9c0; display: flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0; }
.band-letter { font-size: 30pt; font-weight: 800; line-height: 1; color: #08701a; }
.score-detail { flex: 1; min-width: 0; }
.score-total { font-size: 13pt; font-weight: 700; }
.pillar-bars { list-style: none; margin: 0 0 2mm; padding: 0; display: flex; flex-direction: column; gap: 1.5mm; }
.pillar-bars li { display: grid; grid-template-columns: 42mm 1fr 14mm; gap: 3mm; align-items: center; }
.pillar-bars li > span:last-child { text-align: right; }
.pillars { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4mm; }
.pillar { border: 1px solid #d6d9d7; border-radius: 3mm; padding: 3mm 4mm; break-inside: avoid; }
.pillar h3 { margin: 0 0 2mm; }
.facts { margin: 0; display: flex; flex-direction: column; gap: 1.5mm; }
.facts div { display: flex; justify-content: space-between; gap: 2mm; border-bottom: 1px solid #efefef; padding-bottom: 1mm; }
.facts dt { color: #5f6361; font-size: 8.5pt; }
.facts dd { margin: 0; font-weight: 600; text-align: right; white-space: nowrap; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
.plain { margin: 0; padding-left: 4mm; display: flex; flex-direction: column; gap: 1mm; }
.banner { background: #fdeceb; color: #b42318; border: 1px solid #f3b4b0; border-radius: 2mm; padding: 1.5mm 4mm; font-weight: 700; text-align: center; margin-bottom: -2mm; }
`;

/** The passport as one self-contained HTML document (fonts inlined), ready for Chromium. */
export function renderPassportHtml(snapshot: PassportSnapshot, options: PassportOptions): string {
  const body = (<Passport snapshot={snapshot} options={options} />).value;
  const title = `${t(options.locale, "passport.title")} · ${snapshot.company.legalName} · ${snapshot.period.from.slice(0, 4)}`;
  const escape = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!DOCTYPE html><html lang="${options.locale}"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${fontFaces()}\n${CSS}</style></head><body>${body}</body></html>`;
}
