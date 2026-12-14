import { isLocale } from "@esg/i18n";
import { NextResponse, type NextRequest } from "next/server";
import { reportXlsx } from "@/lib/report-files";
import { createClient } from "@/lib/supabase/server";

// The Excel writer needs the Node.js runtime.
export const runtime = "nodejs";

/** The VSME report's datapoints as an Excel file. Row-level security limits it to members of the company. */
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
  const pdf = await reportXlsx(supabase, id, locale);
  if (!pdf) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(pdf.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
