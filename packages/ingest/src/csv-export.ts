// Writing CSV for users to download (e.g. the error report). Cells that a spreadsheet would run
// as a formula (= + - @, tab, carriage return) are prefixed with an apostrophe.

export function csvSafe(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text with a UTF-8 BOM so Excel shows Cyrillic correctly. */
export function toCsv(rows: readonly (readonly (string | number | null)[])[]): string {
  return `\uFEFF${rows.map((r) => r.map(csvSafe).join(",")).join("\r\n")}\r\n`;
}
