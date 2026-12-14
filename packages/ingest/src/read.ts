// Node-only: detects what kind of file was uploaded, its text encoding, and reads it into rows.
import Decimal from "decimal.js";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";

export type FileKind = "csv" | "xlsx" | "camt053" | "xls" | "unknown";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

const startsWith = (buf: Uint8Array, bytes: number[]) => bytes.every((b, i) => buf[i] === b);

/**
 * Many Bulgarian bank exports are Windows-1251. A file that is valid UTF-8 is read as UTF-8
 * (Cyrillic in Windows-1251 is practically never valid UTF-8); otherwise as Windows-1251.
 */
export function decodeText(buf: Uint8Array): { text: string; encoding: string } {
  if (startsWith(buf, [0xef, 0xbb, 0xbf])) {
    return { text: new TextDecoder("utf-8").decode(buf.subarray(3)), encoding: "utf-8" };
  }
  if (startsWith(buf, [0xff, 0xfe])) {
    return { text: new TextDecoder("utf-16le").decode(buf.subarray(2)), encoding: "utf-16le" };
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1251").decode(buf), encoding: "windows-1251" };
  }
}

/** Looks at the bytes, not the file name or the browser's MIME type. */
export function sniffKind(buf: Uint8Array): FileKind {
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) return "xlsx";
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0])) return "xls";
  const head = decodeText(buf.subarray(0, 4096))
    .text.replace(/^\uFEFF/, "")
    .trimStart();
  if (head.startsWith("<")) return /camt\.053/.test(head) ? "camt053" : "unknown";
  // Text files have no NUL bytes; binary files (PDF, images) do or start with a signature.
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return "unknown";
  if (buf.subarray(0, 4096).includes(0)) return "unknown";
  return "csv";
}

/** Reads CSV text into rows, finding the separator (; , tab or |) by itself. */
export function readCsv(text: string): string[][] {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimitersToGuess: [";", ",", "\t", "|"],
    // Blank lines are kept so row numbers match the lines a user sees in Excel.
    skipEmptyLines: false,
  });
  const rows = result.data.map((row) => row.map((c) => (c ?? "").toString()));
  while (rows.length > 0 && rows[rows.length - 1]!.every((c) => c.trim() === "")) rows.pop();
  return rows;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Reads the first sheet of an .xlsx file. Numbers stay exact text; dates become yyyy-MM-dd. */
export async function readXlsx(buf: Uint8Array): Promise<string[][]> {
  const data = await readSheet<string>(Buffer.from(buf), { parseNumber: (s: string) => s });
  return data.map((row) =>
    row.map((c) => {
      if (c === null || c === undefined) return "";
      if (c instanceof Date) {
        return `${c.getUTCFullYear()}-${pad(c.getUTCMonth() + 1)}-${pad(c.getUTCDate())}`;
      }
      // Excel keeps numbers as binary doubles (99.9 is stored as 99.90000000000001) and shows
      // 15 significant digits; do the same so amounts match what the user sees.
      if (typeof c === "string" && /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(c)) {
        return new Decimal(Number(c).toPrecision(15)).toString();
      }
      return String(c);
    }),
  );
}
