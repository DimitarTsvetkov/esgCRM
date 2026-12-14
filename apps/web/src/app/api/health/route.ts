import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Health check for uptime monitoring (step 2.11): can the app reach the database?
 * Public, so it says nothing but ok/failed and the time taken; no versions, keys or errors.
 */
export async function GET() {
  const started = Date.now();
  let db: boolean;
  try {
    const { url, anonKey } = supabaseEnv();
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await supabase
      .from("esg_categories")
      .select("code", { head: true, count: "exact" })
      .limit(1);
    db = !error;
  } catch {
    db = false;
  }
  return NextResponse.json(
    { status: db ? "ok" : "failed", database: db ? "ok" : "failed", ms: Date.now() - started },
    { status: db ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
