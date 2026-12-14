// Downloads an evidence file. Row-level security on evidence_files and storage.objects lets only
// members of the company read it; the file is always sent as a download, never shown inline.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return new NextResponse(null, { status: 401 });
  const { data: row } = await supabase
    .from("evidence_files")
    .select("storage_path, file_name, content_type")
    .eq("id", id)
    .maybeSingle();
  if (!row) return new NextResponse(null, { status: 404 });
  const { data: blob, error } = await supabase.storage
    .from("evidence")
    .download(row.storage_path as string);
  if (error || !blob) return new NextResponse(null, { status: 404 });
  const name = String(row.file_name);
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new NextResponse(blob, {
    headers: {
      "Content-Type": String(row.content_type),
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
