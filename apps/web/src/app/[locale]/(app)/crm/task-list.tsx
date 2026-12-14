import { formatDate, type Locale } from "@esg/i18n";
import { Button, StatusBadge } from "@esg/ui";
import { CheckCircle2, Circle, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { TaskRow } from "@/lib/crm";
import { isOverdue } from "@/lib/crm-core";
import { deleteTask, setTaskStatus } from "./actions";

/** Today's date in Sofia as YYYY-MM-DD, for overdue checks. */
export function todayInSofia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
}

export async function TaskList({
  tasks,
  locale,
  names,
  editable,
  accountId,
  about,
  empty,
}: {
  tasks: TaskRow[];
  locale: Locale;
  /** Display names of assignees. */
  names: Map<string, string>;
  editable: boolean;
  /** The company page these tasks are shown on, so it refreshes after a change. */
  accountId?: string;
  /** What each task is about, e.g. the company name with a link (Tasks page). */
  about?: (task: TaskRow) => { label: string; href: string | null } | null;
  empty: string;
}) {
  const t = await getTranslations("crm.tasks");
  const today = todayInSofia();
  if (tasks.length === 0) return <p className="text-sm text-secondary">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {tasks.map((task) => {
        const done = task.status === "done";
        const overdue = isOverdue(task.dueDate, task.status, today);
        const ab = about?.(task) ?? null;
        return (
          <li key={task.id} className="flex flex-wrap items-center gap-3 py-3">
            {editable ? (
              <form action={setTaskStatus}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="id" value={task.id} />
                {accountId ? <input type="hidden" name="accountId" value={accountId} /> : null}
                <input type="hidden" name="status" value={done ? "open" : "done"} />
                <Button
                  type="submit"
                  variant="ghost"
                  size="icon"
                  aria-label={
                    done ? t("reopen", { title: task.title }) : t("complete", { title: task.title })
                  }
                >
                  {done ? (
                    <CheckCircle2 aria-hidden="true" className="text-status-good" />
                  ) : (
                    <Circle aria-hidden="true" />
                  )}
                </Button>
              </form>
            ) : null}
            <div className="min-w-48 flex-1">
              <p className={done ? "text-secondary line-through" : "font-medium"}>{task.title}</p>
              <p className="text-xs text-secondary">
                {[
                  task.assigneeId ? names.get(task.assigneeId) : t("nobody"),
                  task.dueDate ? t("dueOn", { date: formatDate(task.dueDate, locale) }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {ab ? (
                  <>
                    {" · "}
                    {ab.href ? (
                      <Link href={ab.href} className="underline underline-offset-2">
                        {ab.label}
                      </Link>
                    ) : (
                      ab.label
                    )}
                  </>
                ) : null}
              </p>
            </div>
            {overdue ? <StatusBadge status="serious">{t("overdue")}</StatusBadge> : null}
            {done ? <StatusBadge status="good">{t("done")}</StatusBadge> : null}
            {editable ? (
              <form action={deleteTask}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="id" value={task.id} />
                {accountId ? <input type="hidden" name="accountId" value={accountId} /> : null}
                <Button
                  type="submit"
                  variant="ghost"
                  size="icon"
                  aria-label={t("delete", { title: task.title })}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </form>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
