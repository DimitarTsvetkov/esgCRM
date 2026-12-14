"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { formatVerifyCode } from "@esg/pdf";
import { redirect } from "@/i18n/navigation";

/** Reads a typed code forgivingly (case, spaces, O/0, I/1) and opens its check page. */
export async function lookupCode(formData: FormData): Promise<void> {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const code = formatVerifyCode(String(formData.get("code") ?? ""));
  redirect({ href: code ? `/v/${code}` : "/v?error=invalid", locale });
}
