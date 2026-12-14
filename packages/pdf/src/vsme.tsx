/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// The VSME Basic report: every disclosure of the Basic Module (B1–B11) as the company answered
// it. Rendered from the snapshot and the catalogue version it names, never from live tables.
import { label, VS_2026, type Datapoint } from "@esg/catalogue";
import { formatDate, formatEmissions, type Locale } from "@esg/i18n";
import { fontFaces } from "./fonts";
import * as html from "./html";
import { t } from "./messages";
import type { ReportStatus } from "./passport";
import type { VsmeDatapoint, VsmeSnapshot } from "./vsme-snapshot";
import { scalarText, tableView } from "./vsme-values";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { h, Fragment } = html;

export interface VsmeOptions {
  locale: Locale;
  verifyUrl: string;
  verifyHost: string;
  qrSvg: string;
  hash: string;
  status?: ReportStatus;
}

/** The catalogue a snapshot was answered against. Only one version exists so far. */
export function catalogueFor(snapshot: Pick<VsmeSnapshot, "catalogue">) {
  const { id, version } = snapshot.catalogue;
  if (id !== VS_2026.id || version !== VS_2026.version) {
    throw new Error(`Unknown catalogue ${id} v${version}`);
  }
  return VS_2026;
}

export function periodText(period: { from: string; to: string }, locale: Locale): string {
  const year = period.from.slice(0, 4);
  return period.from.endsWith("-01-01") && period.to === `${year}-12-31`
    ? year
    : `${formatDate(period.from, locale)} – ${formatDate(period.to, locale)}`;
}

function Answer({
  dp,
  answer,
  l,
}: {
  dp: Datapoint;
  answer: VsmeDatapoint | undefined;
  l: Locale;
}) {
  const v = (key: string, values?: Record<string, string | number>) =>
    t(l, `vsmeReport.${key}`, values);
  const state = answer?.state ?? "empty";
  if (state === "not_applicable" || state === "omitted") {
    return (
      <p className="closed">
        <strong>{v(state === "omitted" ? "state.omitted" : "state.notApplicable")}</strong>
        {answer?.reason ? ` · ${v("state.reason", { reason: answer.reason })}` : null}
      </p>
    );
  }
  const value = answer?.value ?? null;
  if (dp.type === "table") {
    const view = tableView(dp, value, l);
    if (view.rows.length === 0) return <p className="muted">{v("state.notGiven")}</p>;
    return (
      <table>
        <thead>
          <tr>
            {view.headers.map((head, i) => (
              <th key={i} className={i > 0 || !dp.rows ? undefined : "row-head"}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((r, i) => (
            <tr key={r.key ?? i}>
              {r.label !== null ? <th className="row-head">{r.label}</th> : null}
              {r.cells.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (typeof value !== "string" || value === "") {
    return <p className="muted">{v("state.notGiven")}</p>;
  }
  return (
    <p className={dp.type === "longtext" || dp.type === "text" ? "text" : "value"}>
      {scalarText(dp, value, l)}
    </p>
  );
}

function Report({ snapshot: s, options: o }: { snapshot: VsmeSnapshot; options: VsmeOptions }) {
  const l = o.locale;
  const v = (key: string, values?: Record<string, string | number>) =>
    t(l, `vsmeReport.${key}`, values);
  const catalogue = catalogueFor(s);
  const answers = new Map(s.datapoints.map((d) => [d.code, d]));
  const progress = new Map(s.sections.map((p) => [p.code, p]));
  const period = periodText(s.period, l);
  const banner =
    o.status && o.status !== "issued" ? (
      <div className="banner">{t(l, `passport.status.${o.status}`)}</div>
    ) : null;
  const em = (kg: string) => formatEmissions(kg, l, { maximumFractionDigits: 3 });

  return (
    <>
      {banner}
      <header className="head">
        <div>
          <p className="eyebrow">{v("title")}</p>
          <h1 className={s.company.legalName.length > 60 ? "long" : undefined}>
            {s.company.legalName}
          </h1>
          <p className="muted">
            {s.company.eik ? `${v("eik")} ${s.company.eik}` : null}
            {s.company.eik && s.company.naceCode ? " · " : null}
            {s.company.naceCode ? `${v("nace")} ${s.company.naceCode}` : null}
          </p>
        </div>
        <dl className="head-meta">
          <div>
            <dt>{v("period")}</dt>
            <dd>{period}</dd>
          </div>
          <div>
            <dt>{v("issued")}</dt>
            <dd>{formatDate(s.issue.issuedAt, l)}</dd>
          </div>
          <div>
            <dt>{v("validUntil")}</dt>
            <dd>{formatDate(s.issue.validUntil, l)}</dd>
          </div>
          <div>
            <dt>{v("versionLabel")}</dt>
            <dd>{s.issue.version}</dd>
          </div>
        </dl>
      </header>
      <p className="standard">
        <strong>{v("standard")}</strong>
        <br />
        <span className="muted">{v("legal")}</span>
      </p>

      <div className="intro-grid">
        <div>
          <h2>{v("contents")}</h2>
          <table className="contents">
            <thead>
              <tr>
                <th>{v("section")}</th>
                <th className="num">{v("answered")}</th>
              </tr>
            </thead>
            <tbody>
              {catalogue.sections.map((section) => {
                const p = progress.get(section.code);
                return (
                  <tr key={section.code}>
                    <td>
                      <span className="code">{section.code}</span>{" "}
                      {l === "bg" ? section.title_bg : section.title_en}
                    </td>
                    <td className="num">
                      {p && p.required > 0
                        ? v("progress", { done: p.done, required: p.required })
                        : v("optionalOnly")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {s.small ? <p className="small muted">{v("smallRelief")}</p> : null}
        </div>
        <div className="verify">
          <div className="qr" dangerouslySetInnerHTML={{ __html: o.qrSvg }} />
          <h2>{v("verify.title")}</h2>
          <p className="small">{v("verify.text", { url: o.verifyHost })}</p>
          <p className="code-label">{v("verify.code")}</p>
          <p className="verify-code">{s.issue.verifyCode}</p>
        </div>
      </div>

      {catalogue.sections.map((section) => (
        <section key={section.code} className="section">
          <h2 className="section-title">
            <span className="code">{section.code}</span>{" "}
            {l === "bg" ? section.title_bg : section.title_en}
            <span className="para">{v("para", { para: section.para })}</span>
          </h2>
          {section.datapoints.map((dp) => (
            <div key={dp.code} className="dp">
              <p className="dp-label">
                {label(dp, l)}
                <span className="para">
                  {dp.code} · {v("para", { para: dp.para })}
                </span>
              </p>
              <Answer dp={dp} answer={answers.get(dp.code)} l={l} />
            </div>
          ))}
        </section>
      ))}

      {s.footprint && s.totals ? (
        <section className="section">
          <h2 className="section-title">{v("footprint.title")}</h2>
          <p>{v("footprint.intro")}</p>
          <table>
            <tbody>
              <tr>
                <th className="row-head">{t(l, "passport.scopes.scope1")}</th>
                <td className="num">{em(s.totals.scope1Kg)}</td>
              </tr>
              <tr>
                <th className="row-head">{t(l, "passport.scopes.scope2")}</th>
                <td className="num">{em(s.totals.scope2LocationKg)}</td>
              </tr>
              <tr>
                <th className="row-head">{v("footprint.scope2Market")}</th>
                <td className="num">{em(s.totals.scope2MarketKg)}</td>
              </tr>
              <tr>
                <th className="row-head">{t(l, "passport.scopes.scope3")}</th>
                <td className="num">{em(s.totals.scope3Kg)}</td>
              </tr>
              <tr className="total">
                <th className="row-head">{v("footprint.total")}</th>
                <td className="num">{em(s.totals.totalKg)}</td>
              </tr>
            </tbody>
          </table>
          <p className="small">{t(l, "passport.method.standard")}</p>
          <h3>{t(l, "passport.method.sources")}</h3>
          <table>
            <thead>
              <tr>
                <th>{t(l, "passport.method.source")}</th>
                <th className="num">{t(l, "passport.method.year")}</th>
              </tr>
            </thead>
            <tbody>
              {s.footprint.factorSets.map((f) => (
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
            {t(l, "passport.method.engine", {
              engine: s.footprint.engineVersion,
              date: formatDate(s.footprint.calculatedAt, l),
            })}
          </p>
        </section>
      ) : null}

      <section className="section disclaimer">
        <h2>{v("disclaimer.title")}</h2>
        <p>{v("disclaimer.text")}</p>
        <p className="code-label">{v("verify.hash")}</p>
        <p className="hash">{o.hash}</p>
      </section>
    </>
  );
}

const CSS = `
@page { size: A4; margin: 14mm 16mm 18mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Inter Passport", sans-serif; color: #191919; font-size: 9.5pt; line-height: 1.45;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums; }
h1 { font-size: 17pt; line-height: 1.2; margin: 1mm 0; overflow-wrap: anywhere; }
h1.long { font-size: 13pt; }
h2 { font-size: 11pt; margin: 0 0 3mm; }
h3 { font-size: 9.5pt; margin: 4mm 0 2mm; }
p { margin: 0 0 2mm; }
.muted { color: #5f6361; }
.small { font-size: 8.5pt; }
.eyebrow { color: #08701a; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; font-size: 9pt; margin: 0; }
.head { display: flex; justify-content: space-between; gap: 8mm; border-bottom: 1px solid #d6d9d7; padding-bottom: 4mm; margin-bottom: 4mm; }
.head > div { min-width: 0; }
.head-meta { margin: 0; display: grid; grid-template-columns: auto auto; gap: 1mm 4mm; align-content: start; flex-shrink: 0; }
.head-meta div { display: contents; }
.head-meta dt { color: #5f6361; }
.head-meta dd { margin: 0; font-weight: 600; text-align: right; }
.standard { margin-bottom: 5mm; }
.intro-grid { display: grid; grid-template-columns: 1fr 52mm; gap: 6mm; align-items: start; margin-bottom: 4mm; }
.verify { border: 1px solid #d6d9d7; border-radius: 3mm; padding: 4mm; break-inside: avoid; }
.qr { width: 30mm; height: 30mm; margin-bottom: 2mm; }
.qr svg { width: 100%; height: 100%; }
.code-label { color: #5f6361; font-size: 8.5pt; margin: 2mm 0 0; }
.verify-code { font-size: 10.5pt; font-weight: 700; letter-spacing: .03em; margin: 0; white-space: nowrap; }
.code { font-weight: 700; color: #08701a; }
.section { margin-top: 6mm; }
.section-title { border-bottom: 2px solid #b9d9c0; padding-bottom: 1.5mm; break-after: avoid; }
.para { color: #5f6361; font-weight: 400; font-size: 8pt; margin-left: 2mm; white-space: nowrap; }
.dp { break-inside: avoid; padding: 2mm 0; border-bottom: 1px solid #efefef; }
.dp-label { font-weight: 600; margin-bottom: 1mm; }
.value { font-size: 10pt; margin: 0; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.closed { margin: 0; color: #5f6361; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin: 1mm 0 2mm; }
th, td { text-align: left; padding: 1.2mm 2mm; border-bottom: 1px solid #e7e7e7; vertical-align: top; overflow-wrap: anywhere; }
thead th { color: #5f6361; font-weight: 600; overflow-wrap: normal; word-break: normal; hyphens: manual; }
th.row-head { font-weight: 500; color: #191919; width: 34%; }
.contents td:first-child { width: auto; }
tr.total th, tr.total td { font-weight: 700; border-top: 1px solid #b9b9b9; }
.num { text-align: right; white-space: nowrap; }
.contents td, .contents th { padding: 1mm 2mm; }
.disclaimer { background: #f5f5f4; border-radius: 3mm; padding: 4mm; break-inside: avoid; }
.hash { font-family: ui-monospace, monospace; font-size: 8pt; overflow-wrap: anywhere; margin: 0; }
.banner { background: #fdeceb; color: #b42318; border: 1px solid #f3b4b0; border-radius: 2mm; padding: 1.5mm 4mm; font-weight: 700; text-align: center; margin-bottom: 3mm; }
`;

/** The report as one self-contained HTML document (fonts inlined), ready for Chromium. */
export function renderVsmeHtml(snapshot: VsmeSnapshot, options: VsmeOptions): string {
  const body = (<Report snapshot={snapshot} options={options} />).value;
  const title = `${t(options.locale, "vsmeReport.title")} · ${snapshot.company.legalName} · ${snapshot.period.from.slice(0, 4)}`;
  return `<!DOCTYPE html><html lang="${options.locale}"><head><meta charset="utf-8"><title>${html.escapeHtml(title)}</title><style>${fontFaces()}\n${CSS}</style></head><body>${body}</body></html>`;
}

/** Chromium's running footer: company, report, version, code and page numbers. */
export function vsmeFooterHtml(snapshot: VsmeSnapshot, locale: Locale): string {
  const page = html
    .escapeHtml(t(locale, "passport.page", { page: "\u0000", pages: "\u0001" }))
    .replace("\u0000", '<span class="pageNumber"></span>')
    .replace("\u0001", '<span class="totalPages"></span>');
  const left = html.escapeHtml(
    `${snapshot.company.legalName} · ${t(locale, "vsmeReport.short")} ${periodText(snapshot.period, locale)} · ${t(locale, "passport.version", { version: snapshot.issue.version })}`,
  );
  return `<div style="font-family: sans-serif; font-size: 7pt; color: #5f6361; width: 100%; margin: 0 16mm; display: flex; justify-content: space-between; gap: 6mm; border-top: 1px solid #e7e7e7; padding-top: 1.5mm;"><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${left}</span><span style="white-space: nowrap;">${html.escapeHtml(snapshot.issue.verifyCode)} · ${page}</span></div>`;
}
