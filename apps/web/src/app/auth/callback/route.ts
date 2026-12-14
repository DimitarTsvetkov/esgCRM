import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

// Supabase sends users here after an email link, magic link or Google sign-in.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), "/");
  const locale = next.startsWith("/en") ? "en" : "bg";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL(`/${locale}/login?error=auth.callbackFailed`, origin));
}
