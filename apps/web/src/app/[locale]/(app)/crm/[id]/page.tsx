import { can } from "@esg/auth";
import { formatDate, formatDateTime, type Locale } from "@esg/i18n";
import { Button, Card, CardBody, PageHeader, StatusBadge } from "@esg/ui";
import { getNace, naceLabel } from "@esg/validation/nace";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import {
  loadAccount,
  loadAccountTasks,
  loadContacts,
  loadMembers,
  loadNames,
  loadNotes,
  loadStages,
  loadTimeline,
  stageName,
  type ActivityRow,
  type Stage,
} from "@/lib/crm";
import { CRM_TABS, isUuid, type CrmTab } from "@/lib/crm-core";
import { requireCrm } from "@/lib/crm-session";
import { listSentRequests } from "@/lib/requests";
import { defaultDueDate, OPEN_STATUSES, reportingYears } from "@/lib/requests-core";
import { RequestForm } from "../../requests/forms";
import { RequestCard } from "../../requests/request-card";
import { deleteAccount, deleteContact, deleteNote, setArchived, setStage } from "../actions";
import { AccountForm, ContactForm, NoteEditor, NoteForm, TaskForm } from "../forms";
import { TaskList, todayInSofia } from "../task-list";

const linkClass = "text-sm font-medium text-brand-700 underline underline-offset-4";

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { locale: l, id } = await params;
  const locale = l as Locale;
  const query = await searchParams;
  if (!isUuid(id)) notFound();
  const { active, org, supabase, user } = await requireCrm();
  const account = await loadAccount(supabase, org, id);
  if (!account) notFound();
  const t = await getTranslations("crm");
  const tab: CrmTab = (CRM_TABS as readonly string[]).includes(query.tab ?? "")
    ? (query.tab as CrmTab)
    : "overview";

  const [stages, members, contacts] = await Promise.all([
    loadStages(supabase, org),
    loadMembers(supabase, org),
    loadContacts(supabase, id),
  ]);
  const contactIds = contacts.map((c) => c.id);
  const [tasks, notes, timeline, requests] = await Promise.all([
    loadAccountTasks(supabase, id, contactIds),
    loadNotes(supabase, id, contactIds),
    loadTimeline(supabase, id),
    listSentRequests(supabase, org, { accountId: id }),
  ]);
  const names = await loadNames(supabase, [
    ...members.map((m) => m.id),
    ...notes.map((n) => n.authorId),
    ...requests.map((r) => r.createdBy),
    ...timeline.map((a) => a.actorId),
    ...timeline.flatMap(
      (a) => [a.payload.from, a.payload.to, a.payload.assignee] as (string | null)[],
    ),
  ]);
  const nameOf = (uid: string | null | undefined) =>
    uid ? (names.get(uid) ?? t("unnamed")) : t("fields.nobody");
  const nameMap = new Map([...names].map(([k, v]) => [k, v ?? t("unnamed")]));
  const editable = can(active.role, "crm.edit");
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const currentStage = account.stageId ? stageById.get(account.stageId) : undefined;
  const nace = account.naceCode ? getNace(account.naceCode) : undefined;
  const openTasks = tasks.filter((x) => x.status === "open");
  const contactName = new Map(contacts.map((c) => [c.id, c.fullName]));
  const today = todayInSofia();

  const counts: Record<CrmTab, number | null> = {
    overview: null,
    requests: requests.filter((r) => OPEN_STATUSES.includes(r.status) || r.status === "submitted")
      .length,
    contacts: contacts.length,
    tasks: openTasks.length,
    notes: notes.length,
    timeline: null,
  };

  return (
    <>
      <PageHeader
        title={account.name}
        description={[
          account.eik ? t("eikShort", { eik: account.eik }) : null,
          nace ? `${nace.code} ${naceLabel(nace, locale)}` : null,
          account.city,
        ]
          .filter(Boolean)
          .join(" · ")}
        action={
          <Link href="/crm" className={linkClass}>
            {t("back")}
          </Link>
        }
      />

      <Card>
        <CardBody className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-secondary">{t("fields.stage")}</span>
            {editable ? (
              <form action={setStage} className="flex items-center gap-2">
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="id" value={account.id} />
                <label htmlFor="stage-select" className="sr-only">
                  {t("fields.stage")}
                </label>
                <select
                  id="stage-select"
                  name="stageId"
                  defaultValue={account.stageId ?? ""}
                  className="h-9 rounded-md border border-border-strong bg-surface-1 px-2 text-sm"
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
            ) : (
              <span className="font-medium">
                {stageName(currentStage, locale) ?? t("fields.noStage")}
              </span>
            )}
          </div>
          <Fact
            label={t("fields.manager")}
            value={account.managerId ? nameOf(account.managerId) : "—"}
          />
          <Fact label={t("overview.openTasks")} value={String(openTasks.length)} />
          <Fact
            label={t("overview.platform")}
            value={account.linkedOrgId ? t("overview.linked") : t("overview.notLinked")}
          />
          {account.archivedAt ? (
            <StatusBadge status="neutral">
              {t("archivedOn", { date: formatDate(account.archivedAt, locale) })}
            </StatusBadge>
          ) : null}
          {account.tags.length ? (
            <ul className="flex flex-wrap gap-1" aria-label={t("fields.tags")}>
              {account.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    href={`/crm?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs hover:underline"
                  >
                    {tag}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </CardBody>
      </Card>

      <nav
        aria-label={t("tabs.label")}
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {CRM_TABS.map((key) => (
          <Link
            key={key}
            href={`/crm/${account.id}${key === "overview" ? "" : `?tab=${key}`}`}
            aria-current={tab === key ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === key ? "border-brand-600 font-medium text-primary" : "border-transparent text-secondary hover:text-primary"}`}
          >
            {t(`tabs.${key}`)}
            {counts[key] ? (
              <span className="ml-1 text-xs text-secondary">({counts[key]})</span>
            ) : null}
          </Link>
        ))}
      </nav>

      {tab === "overview" ? (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card>
            <CardBody className="flex flex-col gap-4">
              <h2 className="text-base font-semibold">{t("overview.details")}</h2>
              <AccountForm
                account={account}
                stages={stages.map((s) => ({ value: s.id, label: stageName(s, locale)! }))}
                members={members.map((m) => ({ value: m.id, label: m.name ?? t("unnamed") }))}
                editable={editable}
              />
            </CardBody>
          </Card>
          <div className="flex flex-col gap-4">
            <Card>
              <CardBody className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">{t("overview.recent")}</h2>
                <Timeline
                  items={timeline.slice(0, 5)}
                  locale={locale}
                  stageById={stageById}
                  nameOf={nameOf}
                  t={t}
                />
                {timeline.length > 5 ? (
                  <Link href={`/crm/${account.id}?tab=timeline`} className={linkClass}>
                    {t("overview.allTimeline")}
                  </Link>
                ) : null}
              </CardBody>
            </Card>
            {editable ? (
              <Card>
                <CardBody className="flex flex-col gap-3">
                  <h2 className="text-base font-semibold">{t("overview.manage")}</h2>
                  <form action={setArchived}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="id" value={account.id} />
                    <input type="hidden" name="archive" value={account.archivedAt ? "0" : "1"} />
                    <Button type="submit" variant="secondary" size="sm">
                      {account.archivedAt ? (
                        <ArchiveRestore aria-hidden="true" />
                      ) : (
                        <Archive aria-hidden="true" />
                      )}
                      {account.archivedAt ? t("restore") : t("archive")}
                    </Button>
                  </form>
                  <p className="text-xs text-secondary">{t("archiveHint")}</p>
                  {can(active.role, "crm.delete") ? (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium text-danger-600">
                        {t("delete.open")}
                      </summary>
                      <form action={deleteAccount} className="mt-3 flex flex-col gap-3">
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="id" value={account.id} />
                        <p className="text-secondary">{t("delete.warning")}</p>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="confirm" value="1" required />
                          {t("delete.confirm", { name: account.name })}
                        </label>
                        <div>
                          <Button type="submit" variant="danger" size="sm">
                            <Trash2 aria-hidden="true" />
                            {t("delete.button")}
                          </Button>
                        </div>
                      </form>
                    </details>
                  ) : null}
                </CardBody>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "requests" ? (
        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="sr-only">{t("tabs.requests")}</h2>
            {requests.length === 0 ? (
              <CardBody>
                <p className="text-sm text-secondary">{t("requests.empty")}</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-border">
                {requests.map((r) => (
                  <li key={r.id}>
                    <RequestCard
                      request={r}
                      locale={locale}
                      today={today}
                      editable={editable}
                      senderName={nameOf(r.createdBy)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {editable ? (
            <Card>
              <CardBody className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">{t("requests.new")}</h2>
                <p className="text-sm text-secondary">
                  {account.eik ? t("requests.byEik") : t("requests.byLink")}
                </p>
                <RequestForm
                  accountId={account.id}
                  years={reportingYears(today)}
                  defaultYear={Number(today.slice(0, 4)) - 1}
                  defaultDue={defaultDueDate(today)}
                  minDue={today}
                />
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "contacts" ? (
        <div className="flex flex-col gap-4">
          {contacts.length === 0 ? (
            <Card>
              <CardBody>
                <p className="text-sm text-secondary">{t("contacts.empty")}</p>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <ul className="divide-y divide-border">
                {contacts.map((c) => (
                  <li key={c.id} className="flex flex-col gap-2 px-6 py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="font-medium">{c.fullName}</p>
                        <p className="text-sm text-secondary">
                          {[c.role, t(`contacts.languages.${c.locale}`)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm">
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className={linkClass}>
                            {c.email}
                          </a>
                        ) : null}
                        {c.phone ? (
                          <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className={linkClass}>
                            {c.phone}
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {editable ? (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-brand-700">
                          {t("contacts.edit", { name: c.fullName })}
                        </summary>
                        <div className="mt-3 flex flex-col gap-3">
                          <ContactForm accountId={account.id} contact={c} />
                          <form action={deleteContact}>
                            <input type="hidden" name="locale" value={locale} />
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="accountId" value={account.id} />
                            <Button type="submit" variant="danger" size="sm">
                              <Trash2 aria-hidden="true" />
                              {t("contacts.remove")}
                            </Button>
                          </form>
                          <p className="text-xs text-secondary">{t("contacts.removeHint")}</p>
                        </div>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {editable ? (
            <Card>
              <CardBody className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">{t("contacts.new")}</h2>
                <ContactForm accountId={account.id} />
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "tasks" ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardBody>
              <h2 className="sr-only">{t("tabs.tasks")}</h2>
              <TaskList
                tasks={tasks}
                locale={locale}
                names={nameMap}
                editable={editable}
                accountId={account.id}
                about={(task) =>
                  task.relatedType === "crm_contact" && task.relatedId
                    ? { label: contactName.get(task.relatedId) ?? "", href: null }
                    : null
                }
                empty={t("tasks.empty")}
              />
            </CardBody>
          </Card>
          {editable ? (
            <Card>
              <CardBody className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">{t("tasks.new")}</h2>
                <TaskForm
                  accountId={account.id}
                  contacts={contacts.map((c) => ({ value: c.id, label: c.fullName }))}
                  members={members.map((m) => ({ value: m.id, label: m.name ?? t("unnamed") }))}
                  defaultAssignee={user.id}
                />
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "notes" ? (
        <div className="flex flex-col gap-4">
          {editable ? (
            <Card>
              <CardBody>
                <NoteForm accountId={account.id} />
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardBody>
              <h2 className="sr-only">{t("tabs.notes")}</h2>
              {notes.length === 0 ? (
                <p className="text-sm text-secondary">{t("notes.empty")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {notes.map((n) => {
                    const mine = n.authorId === user.id && editable;
                    return (
                      <li key={n.id} className="flex flex-col gap-2 py-4">
                        <p className="text-xs text-secondary">
                          {nameOf(n.authorId)} · {formatDateTime(n.createdAt, locale)}
                          {n.updatedAt !== n.createdAt ? ` · ${t("notes.edited")}` : ""}
                          {n.relatedType === "crm_contact"
                            ? ` · ${contactName.get(n.relatedId) ?? ""}`
                            : ""}
                        </p>
                        {mine ? (
                          <NoteEditor accountId={account.id} note={n} />
                        ) : (
                          <p className="whitespace-pre-wrap break-words text-sm">{n.body}</p>
                        )}
                        {mine || can(active.role, "crm.delete") ? (
                          <form action={deleteNote}>
                            <input type="hidden" name="locale" value={locale} />
                            <input type="hidden" name="id" value={n.id} />
                            <input type="hidden" name="accountId" value={account.id} />
                            <Button type="submit" variant="ghost" size="sm">
                              <Trash2 aria-hidden="true" />
                              {t("notes.delete")}
                            </Button>
                          </form>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}

      {tab === "timeline" ? (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{t("tabs.timeline")}</h2>
            <p className="text-sm text-secondary">{t("timeline.intro")}</p>
            <Timeline
              items={timeline}
              locale={locale}
              stageById={stageById}
              nameOf={nameOf}
              t={t}
            />
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"crm">>>;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-secondary">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

const FIELDS = ["name", "eik", "nace", "size", "city", "website"] as const;

function describe(
  a: ActivityRow,
  stageById: Map<string, Stage>,
  locale: Locale,
  nameOf: (id: string | null | undefined) => string,
  t: T,
): string {
  const p = a.payload;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const stage = (v: unknown) =>
    (typeof v === "string" ? stageName(stageById.get(v), locale) : null) ?? t("fields.noStage");
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).join(", ") : "");
  switch (a.type) {
    case "account.created":
      return t("timeline.types.accountCreated");
    case "account.stage_changed":
      return t("timeline.types.stageChanged", { from: stage(p.from), to: stage(p.to) });
    case "account.manager_changed":
      return t("timeline.types.managerChanged", { name: nameOf(p.to as string | null) });
    case "account.tags_changed": {
      const added = list(p.added);
      const removed = list(p.removed);
      return [
        added ? t("timeline.types.tagsAdded", { tags: added }) : null,
        removed ? t("timeline.types.tagsRemoved", { tags: removed }) : null,
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "account.updated": {
      const fields = Array.isArray(p.fields)
        ? p.fields
            .filter((f): f is (typeof FIELDS)[number] =>
              (FIELDS as readonly string[]).includes(String(f)),
            )
            .map((f) => t(`timeline.fields.${f}`))
            .join(", ")
        : "";
      return t("timeline.types.updated", { fields });
    }
    case "account.archived":
      return t("timeline.types.archived");
    case "account.restored":
      return t("timeline.types.restored");
    case "contact.added":
      return t("timeline.types.contactAdded", { name: str(p.name) });
    case "contact.updated":
      return t("timeline.types.contactUpdated", { name: str(p.name) });
    case "contact.removed":
      return t("timeline.types.contactRemoved", { name: str(p.name) });
    case "task.created":
      return t("timeline.types.taskCreated", { title: str(p.title) });
    case "task.completed":
      return t("timeline.types.taskCompleted", { title: str(p.title) });
    case "task.reopened":
      return t("timeline.types.taskReopened", { title: str(p.title) });
    case "note.added":
      return t("timeline.types.noteAdded");
    case "request.sent":
    case "request.opened":
    case "request.in_progress":
    case "request.submitted":
    case "request.accepted":
    case "request.rejected":
    case "request.declined":
    case "request.withdrawn":
    case "request.expired":
      return t(`timeline.types.request.${a.type.slice(8) as "sent"}`, {
        year: typeof p.year === "number" ? String(p.year) : "",
      });
    default:
      return t("timeline.types.other");
  }
}

function Timeline({
  items,
  locale,
  stageById,
  nameOf,
  t,
}: {
  items: ActivityRow[];
  locale: Locale;
  stageById: Map<string, Stage>;
  nameOf: (id: string | null | undefined) => string;
  t: T;
}) {
  if (items.length === 0) return <p className="text-sm text-secondary">{t("timeline.empty")}</p>;
  return (
    <ol className="flex flex-col gap-3 border-l border-border pl-4">
      {items.map((a) => (
        <li key={a.id} className="relative text-sm">
          <span
            aria-hidden="true"
            className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border-2 border-surface-1 bg-brand-600"
          />
          <p>{describe(a, stageById, locale, nameOf, t)}</p>
          <p className="text-xs text-secondary">
            {a.actorId
              ? nameOf(a.actorId)
              : a.payload.byCompany === true
                ? t("timeline.company")
                : t("timeline.system")}{" "}
            · <time dateTime={a.occurredAt}>{formatDateTime(a.occurredAt, locale)}</time>
          </p>
        </li>
      ))}
    </ol>
  );
}
