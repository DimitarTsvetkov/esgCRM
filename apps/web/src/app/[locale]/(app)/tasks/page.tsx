import { can } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Card, CardBody, PageHeader } from "@esg/ui";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { accountsForTasks, listTasks, loadMembers } from "@/lib/crm";
import { requireCrm } from "@/lib/crm-session";
import { TaskList } from "../crm/task-list";

export default async function TasksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const { active, org, supabase, user } = await requireCrm();
  const t = await getTranslations("tasksPage");
  const tCrm = await getTranslations("crm");
  const who = query.who === "all" ? "all" : "mine";
  const status = query.status === "done" ? "done" : "open";
  const tasks = await listTasks(supabase, org, {
    assignee: who === "mine" ? user.id : null,
    status,
  });
  const members = await loadMembers(supabase, org);
  const names = new Map(members.map((m) => [m.id, m.name ?? tCrm("unnamed")]));
  const { accountOf, names: accountNames } = await accountsForTasks(supabase, tasks);

  const tabs = [
    { who: "mine", status: "open", label: t("filters.mineOpen") },
    { who: "all", status: "open", label: t("filters.allOpen") },
    { who: "mine", status: "done", label: t("filters.mineDone") },
    { who: "all", status: "done", label: t("filters.allDone") },
  ] as const;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <nav aria-label={t("filters.label")} className="flex flex-wrap gap-1 border-b border-border">
        {tabs.map((x) => {
          const current = x.who === who && x.status === status;
          return (
            <Link
              key={`${x.who}-${x.status}`}
              href={`/tasks?who=${x.who}&status=${x.status}`}
              aria-current={current ? "page" : undefined}
              className={`border-b-2 px-3 py-2 text-sm ${current ? "border-brand-600 font-medium" : "border-transparent text-secondary hover:text-primary"}`}
            >
              {x.label}
            </Link>
          );
        })}
      </nav>
      <Card>
        <CardBody>
          <h2 className="sr-only">
            {tabs.find((x) => x.who === who && x.status === status)!.label}
          </h2>
          <TaskList
            tasks={tasks}
            locale={locale}
            names={names}
            editable={can(active.role, "crm.edit")}
            about={(task) => {
              const id = accountOf(task);
              return id
                ? { label: accountNames.get(id) ?? "", href: `/crm/${id}?tab=tasks` }
                : null;
            }}
            empty={status === "open" ? t("emptyOpen") : t("emptyDone")}
          />
        </CardBody>
      </Card>
      <p className="text-sm text-secondary">{t("hint")}</p>
    </>
  );
}
