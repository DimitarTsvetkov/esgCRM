import type { Locale } from "@esg/i18n";
import { redirect } from "@/i18n/navigation";
import { getUser } from "@/lib/session";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = await getUser();
  redirect({ href: user ? "/dashboard" : "/login", locale });
}
