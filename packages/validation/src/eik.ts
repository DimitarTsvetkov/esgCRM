// ЕИК / BULSTAT (unified identification code) of Bulgarian legal entities.
// 9 digits: company; 13 digits: branch (the first 9 are the company's ЕИК).
// Check digits as used by the Registry Agency (same algorithm as python-stdnum's bg.vat for 9
// digits; 13-digit rule checked against the published samples in mirovit/eik-validator).

export type EikResult =
  | { valid: true; eik: string; kind: "company" | "branch" }
  | { valid: false; reason: "format" | "checksum" };

function digits(value: string): number[] {
  return [...value].map(Number);
}

function weighted(ds: number[], weights: number[]): number {
  return ds.reduce((sum, d, i) => sum + d * weights[i]!, 0) % 11;
}

function nineDigitCheck(first8: number[]): number {
  let r = weighted(first8, [1, 2, 3, 4, 5, 6, 7, 8]);
  if (r === 10) r = weighted(first8, [3, 4, 5, 6, 7, 8, 9, 10]);
  return r % 10;
}

function branchCheck(d9to12: number[]): number {
  let r = weighted(d9to12, [2, 7, 3, 5]);
  if (r === 10) r = weighted(d9to12, [4, 9, 5, 7]);
  return r % 10;
}

/** Normalises spaces, dashes and a "BG" VAT prefix, then validates. */
export function validateEik(input: string): EikResult {
  const eik = input.replace(/[\s.-]/g, "").replace(/^BG/i, "");
  if (!/^(\d{9}|\d{13})$/.test(eik)) return { valid: false, reason: "format" };
  const d = digits(eik);
  if (nineDigitCheck(d.slice(0, 8)) !== d[8]) return { valid: false, reason: "checksum" };
  if (eik.length === 9) return { valid: true, eik, kind: "company" };
  if (branchCheck(d.slice(8, 12)) !== d[12]) return { valid: false, reason: "checksum" };
  return { valid: true, eik, kind: "branch" };
}
