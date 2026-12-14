import { can } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { loadMembers, loadStages, stageName } from "@/lib/crm";
import { requireCrm } from "@/lib/crm-session";
import { AccountForm } from "../forms";

export default async function NewAccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  const { active, org, supabase, user } = await requireCrm();
  if (!can(active.role, "crm.edit")) notFound();
  const t = await getTranslations("crm");
  const [stages, members] = await Promise.all([
    loadStages(supabase, org),
    loadMembers(supabase, org),
  ]);
  return (
    <>
      <PageHeader
        title={t("new.title")}
        description={t("new.subtitle")}
        action={
          <Link
            href="/crm"
            className="text-sm font-medium text-brand-700 underline underline-offset-4"
          >
            {t("back")}
          </Link>
        }
      />
      <Card className="max-w-3xl">
        <CardBody>
          <AccountForm
            account={{
              name: "",
              eik: null,
              naceCode: null,
              sizeBand: null,
              city: null,
              website: null,
              stageId: stages[0]?.id ?? null,
              managerId: user.id,
              tags: [],
            }}
            stages={stages.map((s) => ({ value: s.id, label: stageName(s, locale)! }))}
            members={members.map((m) => ({ value: m.id, label: m.name ?? t("unnamed") }))}
            editable
          />
        </CardBody>
      </Card>
    </>
  );
}
