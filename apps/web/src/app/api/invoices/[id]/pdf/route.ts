import { isLocale } from "@esg/i18n";
import { invoicePdf, type InvoiceDocument } from "@esg/pdf/render";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
// Chromium starts on the first PDF of a fresh server instance; give it time.
export const maxDuration = 60;

/** Prints a stored invoice. Row-level security limits it to the organisation's owners. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locale = request.nextUrl.searchParams.get("locale");
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/.test(id)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Not found", { status: 404 });
  const { data } = await supabase
    .from("invoices")
    .select(
      "number, kind, issue_date, tax_event_date, currency, seller, buyer, lines, subtotal_cents, vat_cents, total_cents, vat_rate, vat_treatment, payment_method, paid_at, related_invoice_id",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return new NextResponse("Not found", { status: 404 });
  // A credit note names the invoice it corrects, with that invoice's date (ЗДДС чл. 115).
  const { data: related } = data.related_invoice_id
    ? await supabase
        .from("invoices")
        .select("number, issue_date")
        .eq("id", data.related_invoice_id)
        .maybeSingle()
    : { data: null };
  const doc: InvoiceDocument = {
    number: data.number,
    kind: data.kind,
    issueDate: data.issue_date,
    taxEventDate: data.tax_event_date,
    currency: data.currency,
    seller: data.seller,
    buyer: data.buyer,
    lines: data.lines,
    subtotalCents: Number(data.subtotal_cents),
    vatCents: Number(data.vat_cents),
    totalCents: Number(data.total_cents),
    vatRate: data.vat_rate,
    vatTreatment: data.vat_treatment,
    paymentMethod: data.payment_method,
    paidAt: data.paid_at,
    relatedNumber: related?.number ?? null,
    relatedDate: related?.issue_date ?? null,
  };
  const bytes = await invoicePdf(doc, locale);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="invoice-${doc.number}-${locale}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
