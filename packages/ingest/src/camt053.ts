// ISO 20022 camt.053 (Bank-to-Customer Statement) reader. Banks in the SEPA area export it as
// XML; amounts are always positive with CdtDbtInd = CRDT (in) or DBIT (out).
import Decimal from "decimal.js";
import { XMLParser } from "fast-xml-parser";
import { normalizeCurrency, toEur } from "./currency";
import { isoDate } from "./date";
import { cleanCell, cleanIban } from "./normalize";
import type { Direction, ParsedTransaction, ParseResult, RowError } from "./types";

type Node = Record<string, unknown>;

const ARRAYS = new Set(["Stmt", "Ntry", "NtryDtls", "TxDtls", "Ustrd", "Strd"]);

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false,
  parseAttributeValue: false,
  // Never expand entities: protects against entity-expansion attacks on uploaded XML.
  processEntities: false,
  isArray: (name) => ARRAYS.has(name),
});

const get = (node: unknown, ...path: string[]): unknown => {
  let cur = node;
  for (const key of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Node)[key];
  }
  return cur;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const text = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "object") return cleanCell((v as Node)["#text"]);
  return cleanCell(v);
};

function readDate(node: unknown): string | null {
  const s = text(get(node, "Dt")) ?? text(get(node, "DtTm"));
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})/.exec(s) : null;
  return m ? isoDate(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

function readAmount(node: unknown): { value: Decimal; currency: string | null } | null {
  if (node === undefined || node === null) return null;
  const raw = text(node);
  const currency =
    typeof node === "object" ? normalizeCurrency(String((node as Node)["@Ccy"] ?? "")) : null;
  if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return null;
  return { value: new Decimal(raw), currency };
}

function remittance(tx: unknown): string | null {
  const parts = list(get(tx, "RmtInf", "Ustrd")).map(text);
  for (const strd of list(get(tx, "RmtInf", "Strd"))) {
    parts.push(text(get(strd, "CdtrRefInf", "Ref")), text(get(strd, "AddtlRmtInf")));
  }
  const joined = parts.filter((s): s is string => s !== null).join(" ");
  return joined === "" ? null : joined;
}

export function isCamt053(xml: string): boolean {
  return /urn:iso:std:iso:20022:tech:xsd:camt\.053/.test(xml.slice(0, 4096));
}

/**
 * Reads every entry (Ntry) of every statement. A batch entry with several transaction details
 * that each carry an amount is split into those transactions; otherwise the entry is one row.
 * The counterparty is the creditor for money out and the debtor for money in.
 */
export function parseCamt053(xml: string): ParseResult & { accounts: string[] } {
  const doc = parser.parse(xml) as Node;
  const statements = list(get(doc, "Document", "BkToCstmrStmt", "Stmt"));
  const transactions: ParsedTransaction[] = [];
  const errors: RowError[] = [];
  const accounts = new Set<string>();
  let entryNo = 0;
  for (const stmt of statements) {
    const account =
      cleanIban(text(get(stmt, "Acct", "Id", "IBAN"))) ??
      text(get(stmt, "Acct", "Id", "Othr", "Id"));
    if (account) accounts.add(account);
    const accountCurrency = normalizeCurrency(text(get(stmt, "Acct", "Ccy")));
    for (const entry of list(get(stmt, "Ntry"))) {
      entryNo++;
      const raw = JSON.stringify(entry).slice(0, 500);
      const fail = (reason: RowError["reason"]) => errors.push({ row: entryNo, reason, raw });
      const indicator = text(get(entry, "CdtDbtInd"));
      const direction: Direction | null =
        indicator === "DBIT" ? "out" : indicator === "CRDT" ? "in" : null;
      if (!direction) {
        fail("direction_unknown");
        continue;
      }
      // Reversals (RvslInd = true) flip the direction of the original booking.
      const reversed = text(get(entry, "RvslInd")) === "true";
      const finalDirection: Direction = reversed ? (direction === "out" ? "in" : "out") : direction;
      const bookedAt = readDate(get(entry, "BookgDt")) ?? readDate(get(entry, "ValDt"));
      if (!bookedAt) {
        fail(get(entry, "BookgDt") || get(entry, "ValDt") ? "date_invalid" : "date_missing");
        continue;
      }
      const entryAmount = readAmount(get(entry, "Amt"));
      if (!entryAmount) {
        fail(get(entry, "Amt") === undefined ? "amount_missing" : "amount_invalid");
        continue;
      }
      const details = list(get(entry, "NtryDtls")).flatMap((d) => list(get(d, "TxDtls")));
      const split =
        details.length > 1 &&
        details.every(
          (d) => readAmount(get(d, "Amt") ?? get(d, "AmtDtls", "TxAmt", "Amt")) !== null,
        );
      const parts = split ? details : [details[0]];
      for (const tx of parts) {
        const amount = split
          ? readAmount(get(tx, "Amt") ?? get(tx, "AmtDtls", "TxAmt", "Amt"))!
          : entryAmount;
        if (amount.value.isZero()) continue;
        const currency = amount.currency ?? accountCurrency;
        if (!currency) {
          fail("currency_invalid");
          continue;
        }
        const party = finalDirection === "out" ? "Cdtr" : "Dbtr";
        const partyAccount = finalDirection === "out" ? "CdtrAcct" : "DbtrAcct";
        const description =
          (tx === undefined ? null : remittance(tx)) ?? text(get(entry, "AddtlNtryInf"));
        transactions.push({
          row: entryNo,
          bookedAt,
          amount: amount.value.toString(),
          direction: finalDirection,
          currency,
          amountEur: toEur(amount.value, currency),
          description,
          counterpartyName:
            text(get(tx, "RltdPties", party, "Nm")) ??
            text(get(tx, "RltdPties", party, "Pty", "Nm")),
          counterpartyIban: cleanIban(text(get(tx, "RltdPties", partyAccount, "Id", "IBAN"))),
          reference:
            text(get(tx, "Refs", "EndToEndId")) ??
            text(get(entry, "AcctSvcrRef")) ??
            text(get(entry, "NtryRef")),
          accountRef: account,
        });
      }
    }
  }
  // "NOTPROVIDED" is the ISO placeholder for a missing end-to-end reference.
  for (const t of transactions) if (t.reference === "NOTPROVIDED") t.reference = null;
  // A batch entry can become several transactions, so rows are counted after splitting.
  const total = transactions.length + errors.length;
  return { transactions, errors, total, accounts: [...accounts] };
}
