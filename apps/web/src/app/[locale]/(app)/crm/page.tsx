import { can } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { Button, Card, CardBody, EmptyState, PageHeader } from "@esg/ui";
import { Building2, Download, LayoutGrid, List, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { inputClass } from "@/components/form";
import { Link } from "@/i18n/navigation";
import {
  allAccounts,
  listAccounts,
  loadMembers,
  loadStages,
  loadTags,
  stageName,
  type AccountRow,
  type Stage,
} from "@/lib/crm";
import { CRM_PAGE_SIZE, filterQuery, parseFilters } from "@/lib/crm-core";
import { requireCrm } from "@/lib/crm-session";
import { setStage } from "./actions";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function CrmPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const f = parseFilters(await searchParams);
  const { active, org, supabase } = await requireCrm();
  const t = await getTranslations("crm");
  const [stages, members, tags] = await Promise.all([
    loadStages(supabase, org),
    loadMembers(supabase, org),
    loadTags(supabase, org),
  ]);
  const editable = can(active.role, "crm.edit");
  const memberName = new Map(members.map((m) => [m.id, m.name ?? t("unnamed")]));
  const stageById = new Map(stages.map((s) => [s.id, s]));

  const list = f.view === "list" ? await listAccounts(supabase, org, f) : null;
  const board = f.view === "board" ? await allAccounts(supabase, org, f, 2000) : null;
  const total = list?.total ?? board?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / CRM_PAGE_SIZE));
  const filtered = Boolean(f.q || f.stage || f.tag || f.manager || f.archived);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        action={
          editable ? (
            <Link
              href="/crm/new"
              className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-input)] bg-brand-600 px-4 text-sm font-medium text-on-brand hover:bg-brand-700"
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("add")}
            </Link>
          ) : null
        }
      />

      <Card>
        <CardBody>
          <form method="get" className="flex flex-wrap items-end gap-3" role="search">
            {f.view === "board" ? <input type="hidden" name="view" value="board" /> : null}
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              <span className="font-medium">{t("filters.search")}</span>
              <input
                name="q"
                type="search"
                defaultValue={f.q}
                placeholder={t("filters.searchHint")}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t("fields.stage")}</span>
              <select name="stage" defaultValue={f.stage ?? ""} className={inputClass}>
                <option value="">{t("filters.all")}</option>
                <option value="none">{t("fields.noStage")}</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {stageName(s, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t("fields.tag")}</span>
              <select name="tag" defaultValue={f.tag ?? ""} className={inputClass}>
                <option value="">{t("filters.all")}</option>
                {tags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t("fields.manager")}</span>
              <select name="manager" defaultValue={f.manager ?? ""} className={inputClass}>
                <option value="">{t("filters.all")}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {memberName.get(m.id)}
                  </option>
                ))}
              </select>
            </label>
            {f.view === "list" ? (
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t("filters.sort")}</span>
                <select name="sort" defaultValue={f.sort} className={inputClass}>
                  <option value="name">{t("filters.sortName")}</option>
                  <option value="updated">{t("filters.sortUpdated")}</option>
                  <option value="created">{t("filters.sortCreated")}</option>
                </select>
              </label>
            ) : null}
            <label className="flex h-10 items-center gap-2 text-sm">
              <input type="checkbox" name="archived" value="1" defaultChecked={f.archived} />
              {t("filters.archived")}
            </label>
            <Button type="submit" variant="secondary">
              {t("filters.apply")}
            </Button>
            {filtered ? (
              <Link
                href={`/crm${filterQuery(parseFilters({ view: f.view }))}`}
                className={linkClass}
              >
                {t("filters.clear")}
              </Link>
            ) : null}
          </form>
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-secondary" aria-live="polite">
          {t("count", { count: total })}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <nav
            aria-label={t("view.label")}
            className="flex gap-1 rounded-[var(--radius-input)] border border-border p-1"
          >
            <Link
              href={`/crm${filterQuery(f, { view: "list", page: 1 })}`}
              aria-current={f.view === "list" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${f.view === "list" ? "bg-surface-2 font-medium" : "text-secondary hover:bg-surface-2"}`}
            >
              <List aria-hidden="true" className="size-4" />
              {t("view.list")}
            </Link>
            <Link
              href={`/crm${filterQuery(f, { view: "board", page: 1 })}`}
              aria-current={f.view === "board" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${f.view === "board" ? "bg-surface-2 font-medium" : "text-secondary hover:bg-surface-2"}`}
            >
              <LayoutGrid aria-hidden="true" className="size-4" />
              {t("view.board")}
            </Link>
          </nav>
          <a
            href={`/api/crm/accounts${filterQuery(f, { page: 1, view: "list" }) || "?"}&locale=${locale}`}
            className={`${linkClass} inline-flex items-center gap-1`}
          >
            <Download aria-hidden="true" className="size-4" />
            {t("export")}
          </a>
        </div>
      </div>

      {total === 0 ? (
        <EmptyState
          icon={Building2}
          title={filtered ? t("empty.filteredTitle") : t("empty.title")}
          description={filtered ? t("empty.filteredText") : t("empty.text")}
          action={
            editable && !filtered ? (
              <Link href="/crm/new" className={linkClass}>
                {t("add")}
              </Link>
            ) : undefined
          }
        />
      ) : list ? (
        <AccountTable
          rows={list.rows}
          stageById={stageById}
          memberName={memberName}
          locale={locale}
          t={t}
        />
      ) : (
        <Board
          rows={board!}
          stages={stages}
          locale={locale}
          memberName={memberName}
          editable={editable}
          t={t}
        />
      )}

      {list && pages > 1 ? (
        <nav
          aria-label={t("pagination.label")}
          className="flex items-center justify-between gap-3 text-sm"
        >
          {f.page > 1 ? (
            <Link href={`/crm${filterQuery(f, { page: f.page - 1 })}`} className={linkClass}>
              {t("pagination.previous")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-secondary">{t("pagination.page", { page: f.page, pages })}</span>
          {f.page < pages ? (
            <Link href={`/crm${filterQuery(f, { page: f.page + 1 })}`} className={linkClass}>
              {t("pagination.next")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"crm">>>;

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs"
        >
          {tag}
        </li>
      ))}
    </ul>
  );
}

function AccountTable({
  rows,
  stageById,
  memberName,
  locale,
  t,
}: {
  rows: AccountRow[];
  stageById: Map<string, Stage>;
  memberName: Map<string, string>;
  locale: Locale;
  t: T;
}) {
  return (
    <Card>
      <div className="relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{t("title")}</caption>
          <thead>
            <tr className="border-b border-border text-left text-secondary">
              <th scope="col" className="px-6 py-3 font-medium">
                {t("fields.name")}
              </th>
              <th scope="col" className="px-3 py-3 font-medium">
                {t("fields.eik")}
              </th>
              <th scope="col" className="px-3 py-3 font-medium">
                {t("fields.stage")}
              </th>
              <th scope="col" className="px-3 py-3 font-medium">
                {t("fields.manager")}
              </th>
              <th scope="col" className="px-3 py-3 font-medium">
                {t("fields.tags")}
              </th>
              <th scope="col" className="px-6 py-3 font-medium">
                {t("fields.city")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-border last:border-0 hover:bg-surface-2">
                <th scope="row" className="px-6 py-3 text-left font-medium">
                  <Link href={`/crm/${a.id}`} className="hover:underline">
                    {a.name}
                  </Link>
                </th>
                <td className="px-3 py-3 tabular-nums">{a.eik ?? "—"}</td>
                <td className="px-3 py-3">
                  {stageName(a.stageId ? stageById.get(a.stageId) : undefined, locale) ??
                    t("fields.noStage")}
                </td>
                <td className="px-3 py-3">
                  {a.managerId ? (memberName.get(a.managerId) ?? t("unnamed")) : "—"}
                </td>
                <td className="px-3 py-3">
                  <Tags tags={a.tags} />
                </td>
                <td className="px-6 py-3">{a.city ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Columns by stage. Moving a card is a small form, so it works by keyboard and without JavaScript. */
function Board({
  rows,
  stages,
  locale,
  memberName,
  editable,
  t,
}: {
  rows: AccountRow[];
  stages: Stage[];
  locale: Locale;
  memberName: Map<string, string>;
  editable: boolean;
  t: T;
}) {
  const columns: Array<{ id: string | null; name: string }> = [
    ...stages.map((s) => ({ id: s.id, name: stageName(s, locale)! })),
  ];
  if (rows.some((r) => r.stageId === null))
    columns.unshift({ id: null, name: t("fields.noStage") });
  return (
    <ul
      className="relative flex w-0 min-w-full gap-4 overflow-x-auto pb-2"
      aria-label={t("view.board")}
    >
      {columns.map((col) => {
        const cards = rows.filter((r) => r.stageId === col.id);
        const headingId = `stage-${col.id ?? "none"}`;
        return (
          <li
            key={col.id ?? "none"}
            aria-labelledby={headingId}
            className="flex w-72 shrink-0 flex-col gap-3 rounded-[var(--radius-card)] bg-surface-2 p-3"
          >
            <h2 id={headingId} className="flex items-center justify-between text-sm font-semibold">
              {col.name}
              <span className="rounded-full bg-surface-1 px-2 text-xs font-medium text-secondary">
                {cards.length}
              </span>
            </h2>
            <ul className="flex flex-col gap-2">
              {cards.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface-1 p-3"
                >
                  <Link href={`/crm/${a.id}`} className="font-medium hover:underline">
                    {a.name}
                  </Link>
                  <p className="text-xs text-secondary">
                    {[a.eik, a.city, a.managerId ? memberName.get(a.managerId) : null]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  <Tags tags={a.tags} />
                  {editable ? (
                    <form action={setStage} className="flex items-center gap-2">
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="id" value={a.id} />
                      <label className="sr-only" htmlFor={`move-${a.id}`}>
                        {t("board.moveLabel", { name: a.name })}
                      </label>
                      <select
                        id={`move-${a.id}`}
                        name="stageId"
                        defaultValue={a.stageId ?? ""}
                        className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-1 px-2 text-xs"
                      >
                        <option value="">{t("fields.noStage")}</option>
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            {stageName(s, locale)}
                          </option>
                        ))}
                      </select>
                      <Button type="submit" variant="secondary" size="sm">
                        {t("board.move")}
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
