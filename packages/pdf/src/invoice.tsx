/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// The app's own invoice (Bulgarian VAT Act, art. 114), one A4 page, from the stored invoice row.
// "bg" prints Bulgarian only; "en" prints Bulgarian with English under each label, because the
// invoice itself must stay readable in Bulgarian.
import { formatDate, formatMoney, type Locale } from "@esg/i18n";
import { fontFaces } from "./fonts";
import * as html from "./html";
import { t } from "./messages";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { h, Fragment } = html;

export interface InvoiceParty {
  name: string;
  eik: string | null;
  vatNo: string | null;
  address: string;
  country: string;
  /** Reverse charge: the VAT number was confirmed in VIES (time and consultation number). */
  vies?: { checkedAt: string; requestId: string | null } | undefined;
}

export interface InvoiceDocument {
  number: string;
  kind: "invoice" | "credit_note";
  issueDate: string;
  taxEventDate: string;
  currency: string;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  lines: {
    code: string;
    description?: string | undefined;
    periodFrom: string | null;
    periodTo: string | null;
    quantity: number;
    unitCents: number;
    amountCents: number;
  }[];
  subtotalCents: number;
  vatCents: number;
  totalCents: number;
  vatRate: string | null;
  vatTreatment: "standard" | "reverse_charge" | "outside_scope" | "exempt";
  paymentMethod: string;
  paidAt: string | null;
  relatedNumber?: string | null | undefined;
  /** Issue date of the corrected invoice (credit notes, ЗДДС чл. 115). */
  relatedDate?: string | null | undefined;
}

// The invoice is always readable in Bulgarian; English is added under each label for "en".
const BG: Locale = "bg";
const EN: Locale = "en";

const KNOWN_LINES = new Set([
  "subscription.starter.year",
  "subscription.growth.month",
  "subscription.growth.year",
  "proration",
  "discount",
]);

function label(locale: Locale, key: string, values: Record<string, string | number> = {}) {
  const bg = t(BG, `invoice.${key}`, values);
  if (locale === "bg") return <>{bg}</>;
  return (
    <>
      {bg}
      <span className="en">{t(EN, `invoice.${key}`, values)}</span>
    </>
  );
}

/** Plain text in the invoice language (both languages joined for "en"). */
function text(locale: Locale, key: string, values: Record<string, string | number> = {}) {
  const bg = t(BG, `invoice.${key}`, values);
  return locale === "bg" ? bg : `${bg} / ${t(EN, `invoice.${key}`, values)}`;
}

function InvoicePage({ doc, locale }: { doc: InvoiceDocument; locale: Locale }) {
  const money = (cents: number) =>
    doc.currency === "EUR"
      ? formatMoney(cents / 100, "bg")
      : new Intl.NumberFormat("bg-BG", { style: "currency", currency: doc.currency }).format(
          cents / 100,
        );
  const date = (d: string) => formatDate(d, "bg");
  const party = (key: "seller" | "buyer", p: InvoiceParty) => (
    <div className="party">
      <h2>{label(locale, key)}</h2>
      <p className="party-name">{p.name}</p>
      <dl>
        {p.eik ? (
          <div>
            <dt>{label(locale, "eik")}</dt>
            <dd>{p.eik}</dd>
          </div>
        ) : null}
        {p.vatNo ? (
          <div>
            <dt>{label(locale, "vatNo")}</dt>
            <dd>
              {p.vatNo}
              {p.vies ? (
                <span className="vies">
                  {text(
                    locale,
                    p.vies.requestId ? "viesRequest" : "viesChecked",
                    p.vies.requestId
                      ? { date: date(p.vies.checkedAt.slice(0, 10)), id: p.vies.requestId }
                      : { date: date(p.vies.checkedAt.slice(0, 10)) },
                  )}
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>{label(locale, "address")}</dt>
          <dd>
            {p.address}
            {p.country !== "BG" ? `, ${p.country}` : ""}
          </dd>
        </div>
      </dl>
    </div>
  );
  const lineText = (l: InvoiceDocument["lines"][number]) =>
    KNOWN_LINES.has(l.code)
      ? text(locale, `lines.${l.code}`)
      : (l.description ?? text(locale, "lines.other"));

  return (
    <section className="page">
      <header className="head">
        <div>
          <h1>{label(locale, doc.kind === "credit_note" ? "creditNote" : "title")}</h1>
          <p className="original">{label(locale, "original")}</p>
        </div>
        <dl className="meta">
          <div>
            <dt>{label(locale, "number")}</dt>
            <dd className="number">{doc.number}</dd>
          </div>
          <div>
            <dt>{label(locale, "issueDate")}</dt>
            <dd>{date(doc.issueDate)}</dd>
          </div>
          <div>
            <dt>{label(locale, "taxEventDate")}</dt>
            <dd>{date(doc.taxEventDate)}</dd>
          </div>
          {doc.relatedNumber ? (
            <div>
              <dt>{label(locale, "relatedInvoice")}</dt>
              <dd>
                {doc.relatedDate
                  ? t(BG, "invoice.relatedInvoiceDate", {
                      number: doc.relatedNumber,
                      date: date(doc.relatedDate),
                    })
                  : doc.relatedNumber}
              </dd>
            </div>
          ) : null}
        </dl>
      </header>

      <div className="parties">
        {party("seller", doc.seller)}
        {party("buyer", doc.buyer)}
      </div>

      <table>
        <thead>
          <tr>
            <th className="n">№</th>
            <th>{label(locale, "service")}</th>
            <th>{label(locale, "period")}</th>
            <th className="num">{label(locale, "quantity")}</th>
            <th className="num">{label(locale, "unitPrice")}</th>
            <th className="num">{label(locale, "amount")}</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr>
              <td className="n">{i + 1}</td>
              <td>{lineText(l)}</td>
              <td className="nowrap">
                {l.periodFrom && l.periodTo ? `${date(l.periodFrom)} – ${date(l.periodTo)}` : "—"}
              </td>
              <td className="num">{l.quantity}</td>
              <td className="num nowrap">{money(l.unitCents)}</td>
              <td className="num nowrap">{money(l.amountCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="totals">
        <div>
          <dt>{label(locale, "taxBase")}</dt>
          <dd>{money(doc.subtotalCents)}</dd>
        </div>
        <div>
          <dt>
            {doc.vatTreatment === "standard"
              ? label(locale, "vatAt", { rate: Number(doc.vatRate).toLocaleString("bg-BG") })
              : label(locale, "vat")}
          </dt>
          <dd>{money(doc.vatCents)}</dd>
        </div>
        <div className="grand">
          <dt>{label(locale, "total")}</dt>
          <dd>{money(doc.totalCents)}</dd>
        </div>
      </dl>

      {doc.vatTreatment !== "standard" ? (
        <p className="basis">{label(locale, `basis.${doc.vatTreatment}`)}</p>
      ) : null}

      <p>
        {label(locale, `paid.${doc.paymentMethod === "card" ? "card" : "other"}`, {
          date: doc.paidAt ? formatDate(doc.paidAt, "bg") : "—",
        })}
      </p>

      <p className="foot">{label(locale, "signatureNote")}</p>
    </section>
  );
}

const CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Inter Passport", sans-serif; color: #191919; font-size: 9.5pt; line-height: 1.45;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums; }
.page { position: relative; width: 210mm; min-height: 297mm; padding: 16mm 16mm 22mm; display: flex; flex-direction: column; gap: 6mm; }
.en { display: block; color: #5f6361; font-weight: 400; font-size: .82em; }
.vies { display: block; color: #5f6361; font-size: .82em; }
h1 { font-size: 20pt; margin: 0; letter-spacing: .02em; }
h1 .en { font-size: 10pt; letter-spacing: 0; }
h2 { font-size: 9pt; color: #5f6361; text-transform: uppercase; letter-spacing: .04em; margin: 0 0 2mm; }
h2 .en { text-transform: none; letter-spacing: 0; }
p { margin: 0; }
.original { font-weight: 700; color: #08701a; margin-top: 1mm; }
.head { display: flex; justify-content: space-between; gap: 10mm; border-bottom: 1px solid #d6d9d7; padding-bottom: 5mm; }
.meta { margin: 0; display: grid; grid-template-columns: auto auto; gap: 1.5mm 5mm; align-content: start; }
.meta div { display: contents; }
.meta dt { color: #5f6361; }
.meta dd { margin: 0; font-weight: 600; text-align: right; }
.meta .number { font-size: 12pt; letter-spacing: .04em; }
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
.party { border: 1px solid #d6d9d7; border-radius: 3mm; padding: 4mm; }
.party-name { font-weight: 700; font-size: 10.5pt; margin-bottom: 2mm; overflow-wrap: anywhere; }
.party dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 1mm 3mm; }
.party dl div { display: contents; }
.party dt { color: #5f6361; }
.party dd { margin: 0; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
th, td { text-align: left; padding: 2mm; border-bottom: 1px solid #e7e7e7; vertical-align: top; }
th { color: #5f6361; font-weight: 600; border-bottom-color: #c9cccb; }
.num { text-align: right; }
.n { width: 8mm; }
.nowrap { white-space: nowrap; }
.totals { margin: 0 0 0 auto; width: 90mm; display: grid; grid-template-columns: 1fr auto; gap: 1.5mm 6mm; }
.totals div { display: contents; }
.totals dt { color: #5f6361; }
.totals dd { margin: 0; text-align: right; font-weight: 600; white-space: nowrap; }
.totals .grand dt, .totals .grand dd { color: #191919; font-weight: 700; font-size: 11pt; border-top: 1px solid #c9cccb; padding-top: 2mm; }
.basis { background: #f5f5f4; border-radius: 2mm; padding: 3mm 4mm; }
.foot { position: absolute; left: 16mm; right: 16mm; bottom: 10mm; font-size: 7.5pt; color: #5f6361; border-top: 1px solid #e7e7e7; padding-top: 2mm; }
`;

/** The invoice as one self-contained HTML document, ready for Chromium. */
export function renderInvoiceHtml(doc: InvoiceDocument, locale: Locale): string {
  const body = (<InvoicePage doc={doc} locale={locale} />).value;
  const title = `${text(locale, doc.kind === "credit_note" ? "creditNote" : "title")} ${doc.number}`;
  const escape = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!DOCTYPE html><html lang="bg"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${fontFaces()}\n${CSS}</style></head><body>${body}</body></html>`;
}
