import type { Locale } from "@esg/i18n";
import { redirect } from "@/i18n/navigation";
import { loadProfile } from "@/lib/profile";
import { resumeStep } from "@/lib/profile-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";

/** /setup continues the wizard where the company left off. */
export default async function SetupIndex({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const data = await loadProfile(active.organizationId);
  redirect({ href: `/setup/${data ? resumeStep(data.profile) : "company"}`, locale });
}
