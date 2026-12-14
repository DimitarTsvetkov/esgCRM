import { isLocale } from "@esg/i18n";
import { NextResponse, type NextRequest } from "next/server";
import { reportPdf } from "@/lib/report-files";
import { createClient } from "@/lib/supabase/server";

// Chromium needs the Node.js runtime.
export const runtime = "nodejs";
// Chromium starts on the first PDF of a fresh server instance; give it time.
export const maxDuration = 60;

/** Prints a stored passport or VSME report as PDF. Row-level security limits it to members of the company. */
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
  const pdf = await reportPdf(supabase, id, locale);
  if (!pdf) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(pdf.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
