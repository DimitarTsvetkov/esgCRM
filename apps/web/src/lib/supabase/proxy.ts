import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { supabaseEnv } from "../env";

/** Refreshes the Supabase session cookie on every request, writing it onto `response`. */
export async function updateSession(request: NextRequest, response: NextResponse) {
  const { url, anonKey } = supabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Validates the token with Supabase Auth and refreshes it when needed.
  await supabase.auth.getUser();
  return response;
}
