// @esg/ingest/server: reads uploaded statement files on the server.
import { parseCamt053 } from "./camt053";
import { accountHint, guessTemplate, headerSignature } from "./guess";
import { decodeText, MAX_FILE_BYTES, readCsv, readXlsx, sniffKind } from "./read";
import type { ParseResult, TableTemplate } from "./types";

export { parseCamt053, isCamt053 } from "./camt053";
export { dedupeHashes, sha256Hex } from "./dedupe";
export { decodeText, MAX_FILE_BYTES, readCsv, readXlsx, sniffKind } from "./read";

export type FileProblem = "too_large" | "empty" | "old_excel" | "unsupported" | "unreadable";

export type Analysis =
  | {
      kind: "table";
      format: "csv" | "xlsx";
      encoding: string | null;
      rows: string[][];
      signature: string;
      guess: TableTemplate;
      account: string | null;
    }
  | {
      kind: "camt053";
      format: "camt053";
      encoding: string;
      result: ParseResult & { accounts: string[] };
    }
  | { kind: "problem"; problem: FileProblem };

/** Reads an uploaded file: a table to map (CSV, Excel) or a camt.053 statement ready to import. */
export async function analyzeFile(buf: Uint8Array): Promise<Analysis> {
  if (buf.byteLength === 0) return { kind: "problem", problem: "empty" };
  if (buf.byteLength > MAX_FILE_BYTES) return { kind: "problem", problem: "too_large" };
  const kind = sniffKind(buf);
  try {
    if (kind === "xls") return { kind: "problem", problem: "old_excel" };
    if (kind === "unknown") return { kind: "problem", problem: "unsupported" };
    if (kind === "camt053") {
      const { text, encoding } = decodeText(buf);
      return { kind: "camt053", format: "camt053", encoding, result: parseCamt053(text) };
    }
    let rows: string[][];
    let encoding: string | null = null;
    if (kind === "xlsx") rows = await readXlsx(buf);
    else {
      const decoded = decodeText(buf);
      encoding = decoded.encoding;
      rows = readCsv(decoded.text);
    }
    if (rows.length === 0) return { kind: "problem", problem: "empty" };
    const guess = guessTemplate(rows);
    return {
      kind: "table",
      format: kind,
      encoding,
      rows,
      signature: headerSignature(rows[guess.headerRow] ?? []),
      guess,
      account: accountHint(rows, guess.headerRow),
    };
  } catch {
    return { kind: "problem", problem: "unreadable" };
  }
}
