// Downloads the rows of an import that could not be read, as CSV (formula-safe).
import { isLocale } from "@esg/i18n";
import { toCsv, type RowError } from "@esg/ingest";
import { getTranslations } from "next-intl/server";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const requested = request.nextUrl.searchParams.get("locale");
  const locale = isLocale(requested) ? requested : "bg";
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return new NextResponse(null, { status: 401 });
  // Row-level security returns nothing unless the user is a member of the importing company.
  const { data } = await supabase
    .from("imports")
    .select("file_name, error_report")
    .eq("id", id)
    .maybeSingle();
  if (!data) return new NextResponse(null, { status: 404 });
  const t = await getTranslations({ locale, namespace: "imports" });
  const errors = (data.error_report ?? []) as RowError[];
  const csv = toCsv([
    [t("table.row"), t("table.problem"), t("table.content")],
    ...errors.map((e) => [e.row, t(`rowErrors.${e.reason}`), e.raw]),
  ]);
  const base = String(data.file_name)
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w.-]+/g, "_");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base || "import"}-errors.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
