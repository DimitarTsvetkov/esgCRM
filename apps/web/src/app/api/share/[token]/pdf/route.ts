import { isLocale } from "@esg/i18n";
import type { PassportSnapshot } from "@esg/pdf";
import { NextResponse, type NextRequest } from "next/server";
import type { ReportRow } from "@/lib/passport";
import { renderStoredPassport } from "@/lib/passport-pdf";
import { isShareToken } from "@/lib/share-core";
import { createClient } from "@/lib/supabase/server";

// Chromium needs the Node.js runtime.
export const runtime = "nodejs";
// Chromium starts on the first PDF of a fresh server instance; give it time.
export const maxDuration = 60;

/** The passport behind an open share link, as PDF. No account needed; the link is the key. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const locale = request.nextUrl.searchParams.get("locale");
  if (!isLocale(locale) || !isShareToken(token)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("share_link_report", { token });
  if (error) console.error("share_link_report failed", error.message);
  const row = (Array.isArray(data) ? data[0] : null) as
    (ReportRow & { snapshot: PassportSnapshot }) | null | undefined;
  if (!row) return new NextResponse("Not found", { status: 404 });
  const pdf = await renderStoredPassport(row, locale);
  return new NextResponse(Buffer.from(pdf.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
