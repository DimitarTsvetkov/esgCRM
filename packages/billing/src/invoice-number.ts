// Invoice numbers: ten digits, from one series (Bulgarian VAT Act, art. 114(1)(1)).

export function formatInvoiceNumber(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 9_999_999_999) throw new RangeError("invoice_number");
  return String(n).padStart(10, "0");
}

export function isInvoiceNumber(value: string): boolean {
  return /^[0-9]{10}$/.test(value) && value !== "0000000000";
}
