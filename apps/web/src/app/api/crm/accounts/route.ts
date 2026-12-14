// Downloads the companies of the CRM that match the list filters, as CSV (formula-safe).
import { usesCrm } from "@esg/auth";
import { partnerWorkspaces } from "@/lib/features";
import { isLocale } from "@esg/i18n";
import { toCsv } from "@esg/ingest";
import { getTranslations } from "next-intl/server";
import { NextResponse, type NextRequest } from "next/server";
import { allAccounts, loadMembers, loadStages, stageName } from "@/lib/crm";
import { parseFilters } from "@/lib/crm-core";
import { getActiveMembership, getMemberships } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const locale = isLocale(params.locale) ? params.locale : "bg";
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return new NextResponse(null, { status: 401 });
  const active = await getActiveMembership(await getMemberships(user.user.id));
  if (!active || !usesCrm(active.organizationType) || !partnerWorkspaces()) {
    return new NextResponse(null, { status: 404 });
  }
  const org = active.organizationId;
  const f = parseFilters(params);
  const [rows, stages, members] = await Promise.all([
    allAccounts(supabase, org, f, 50_000),
    loadStages(supabase, org),
    loadMembers(supabase, org),
  ]);
  const t = await getTranslations({ locale, namespace: "crm" });
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const names = new Map(members.map((m) => [m.id, m.name ?? ""]));
  const csv = toCsv([
    [
      t("fields.name"),
      t("fields.eik"),
      t("fields.nace"),
      t("fields.sizeBand"),
      t("fields.city"),
      t("fields.website"),
      t("fields.stage"),
      t("fields.manager"),
      t("fields.tags"),
      t("csv.updated"),
    ],
    ...rows.map((a) => [
      a.name,
      a.eik,
      a.naceCode,
      a.sizeBand,
      a.city,
      a.website,
      stageName(a.stageId ? stageById.get(a.stageId) : undefined, locale),
      a.managerId ? (names.get(a.managerId) ?? "") : null,
      a.tags.join(", "),
      a.updatedAt.slice(0, 10),
    ]),
  ]);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="companies-${day}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
