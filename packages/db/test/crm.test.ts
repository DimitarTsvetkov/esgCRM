// CRM (step 2.3): accounts, contacts, tasks, notes and the generated timeline.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("crm", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let operator: string;
  let contributor: string;
  let viewer: string;
  let stranger: string;
  let smeOwner: string;
  let partner: string;
  let otherPartner: string;
  let sme: string;
  let stages: Map<string, string>;

  const createOrg = (userId: string, name: string, type: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] =
        await tx`SELECT public.create_organization(${name}, ${type}::public.organization_type) AS id`;
      return row!.id as string;
    });
  const addAccount = (
    userId: string,
    org: string,
    name: string,
    extra: Record<string, unknown> = {},
  ) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`
        INSERT INTO public.crm_accounts (owner_org_id, name, eik, stage_id, relationship_manager_id, tags, created_by)
        VALUES (${org}, ${name}, ${(extra.eik as string) ?? null}, ${(extra.stage as string) ?? null},
                ${(extra.manager as string) ?? null}, ${(extra.tags as string[]) ?? []}, ${userId})
        RETURNING id`;
      return row!.id as string;
    });
  const timeline = (userId: string, account: string) =>
    asUser(
      sql,
      userId,
      (tx) =>
        tx`SELECT type, payload FROM public.activities WHERE related_type = 'crm_account' AND related_id = ${account} ORDER BY occurred_at, id`,
    );

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    operator = await createUser(sql);
    contributor = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    smeOwner = await createUser(sql);
    partner = await createOrg(owner, "Баланс Счетоводство ООД", "partner");
    otherPartner = await createOrg(stranger, "Друга кантора ООД", "partner");
    sme = await createOrg(smeOwner, "Малка фирма ЕООД", "sme");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${partner}, ${operator}, 'operator'), (${partner}, ${contributor}, 'contributor'),
      (${partner}, ${viewer}, 'viewer')`;
    const rows = await sql`SELECT key, id FROM public.crm_stages WHERE owner_org_id = ${partner}`;
    stages = new Map(rows.map((r) => [r.key as string, r.id as string]));
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("partner, bank and buyer workspaces get the default stages; SMEs do not", async () => {
    const keys = await asUser(
      sql,
      viewer,
      (tx) =>
        tx`SELECT key FROM public.crm_stages WHERE owner_org_id = ${partner} ORDER BY position`,
    );
    expect(keys.map((k) => k.key)).toEqual([
      "invited",
      "onboarding",
      "collecting",
      "in_review",
      "report_issued",
      "renewal_due",
    ]);
    const [row] =
      await sql`SELECT count(*)::int AS n FROM public.crm_pipelines WHERE owner_org_id = ${sme}`;
    expect(row!.n).toBe(0);
  });

  it("an SME cannot use the CRM", async () => {
    await expect(addAccount(smeOwner, sme, "Клиент")).rejects.toThrow(RLS_ERROR);
  });

  it("writers add companies; viewers and other workspaces cannot", async () => {
    await addAccount(operator, partner, "Оператор Клиент ООД");
    await addAccount(contributor, partner, "Сътрудник Клиент ООД");
    await expect(addAccount(viewer, partner, "Зрител ООД")).rejects.toThrow(RLS_ERROR);
    await expect(addAccount(stranger, partner, "Чужд ООД")).rejects.toThrow(RLS_ERROR);
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.crm_accounts WHERE owner_org_id = ${partner}`,
    );
    expect(seen).toHaveLength(0);
  });

  it("stages and managers must belong to the same workspace", async () => {
    const [foreign] =
      await sql`SELECT id FROM public.crm_stages WHERE owner_org_id = ${otherPartner} LIMIT 1`;
    await expect(addAccount(owner, partner, "Грешен етап", { stage: foreign!.id })).rejects.toThrow(
      RLS_ERROR,
    );
    await expect(
      addAccount(owner, partner, "Грешен отговорник", { manager: stranger }),
    ).rejects.toThrow(RLS_ERROR);
  });

  it("one ЕИК per workspace, but two workspaces may both have it", async () => {
    await addAccount(owner, partner, "Бързи Пратки ЕООД", { eik: "131468980" });
    await expect(addAccount(owner, partner, "Дубликат ЕООД", { eik: "131468980" })).rejects.toThrow(
      /crm_accounts_eik_key/,
    );
    await addAccount(stranger, otherPartner, "Бързи Пратки ЕООД", { eik: "131468980" });
  });

  it("the timeline records each change, and nobody can write or change it", async () => {
    const account = await addAccount(owner, partner, "Хронология ООД", {
      stage: stages.get("invited"),
      tags: ["транспорт"],
    });
    await asUser(sql, operator, async (tx) => {
      await tx`UPDATE public.crm_accounts SET stage_id = ${stages.get("collecting")!}, tags = '{транспорт,София}',
        relationship_manager_id = ${operator}, city = 'София' WHERE id = ${account}`;
      const [c] =
        await tx`INSERT INTO public.crm_contacts (owner_org_id, account_id, full_name, email, created_by)
        VALUES (${partner}, ${account}, 'Иван Иванов', 'ivan@example.com', ${operator}) RETURNING id`;
      const [t] =
        await tx`INSERT INTO public.tasks (owner_org_id, title, related_type, related_id, assignee_id, created_by)
        VALUES (${partner}, 'Обади се', 'crm_contact', ${c!.id}, ${contributor}, ${operator}) RETURNING id`;
      await tx`UPDATE public.tasks SET status = 'done' WHERE id = ${t!.id}`;
      await tx`INSERT INTO public.notes (owner_org_id, body, related_type, related_id, author_id)
        VALUES (${partner}, 'Иска отчет до март.', 'crm_account', ${account}, ${operator})`;
      await tx`DELETE FROM public.crm_contacts WHERE id = ${c!.id}`;
    });
    const events = await timeline(viewer, account);
    expect(events.map((e) => e.type)).toEqual([
      "account.created",
      "account.stage_changed",
      "account.manager_changed",
      "account.tags_changed",
      "account.updated",
      "contact.added",
      "task.created",
      "task.completed",
      "note.added",
      "contact.removed",
    ]);
    expect(events[3]!.payload).toEqual({ added: ["София"], removed: [] });
    expect(events[4]!.payload).toEqual({ fields: ["city"] });
    expect(events[9]!.payload).toEqual({ name: "Иван Иванов" });

    // The task about the removed contact moved to the company.
    const [task] =
      await sql`SELECT related_type, related_id, completed_at FROM public.tasks WHERE title = 'Обади се'`;
    expect(task!.related_type).toBe("crm_account");
    expect(task!.related_id).toBe(account);
    expect(task!.completed_at).not.toBeNull();

    await expect(
      asUser(
        sql,
        owner,
        (tx) => tx`INSERT INTO public.activities (owner_org_id, type, related_type, related_id)
        VALUES (${partner}, 'account.created', 'crm_account', ${account})`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(sql, owner, (tx) => tx`DELETE FROM public.activities WHERE related_id = ${account}`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      sql`UPDATE public.activities SET type = 'x' WHERE related_id = ${account}`,
    ).rejects.toThrow(/activities_are_append_only/);
    expect(await timeline(stranger, account)).toHaveLength(0);
  });

  it("only the author edits a note; owners and admins may delete it", async () => {
    const account = await addAccount(owner, partner, "Бележки ООД");
    const [note] = await asUser(
      sql,
      contributor,
      (tx) => tx`INSERT INTO public.notes (owner_org_id, body, related_type, related_id, author_id)
        VALUES (${partner}, 'Първа', 'crm_account', ${account}, ${contributor}) RETURNING id`,
    );
    const edited = await asUser(
      sql,
      operator,
      (tx) => tx`UPDATE public.notes SET body = 'Чужда' WHERE id = ${note!.id} RETURNING id`,
    );
    expect(edited).toHaveLength(0);
    const own = await asUser(
      sql,
      contributor,
      (tx) => tx`UPDATE public.notes SET body = 'Втора' WHERE id = ${note!.id} RETURNING id`,
    );
    expect(own).toHaveLength(1);
    const deleted = await asUser(
      sql,
      owner,
      (tx) => tx`DELETE FROM public.notes WHERE id = ${note!.id} RETURNING id`,
    );
    expect(deleted).toHaveLength(1);
  });

  it("notes and tasks must point at something in the same workspace", async () => {
    const foreign = await addAccount(stranger, otherPartner, "Чужд клиент ООД");
    await expect(
      asUser(
        sql,
        owner,
        (
          tx,
        ) => tx`INSERT INTO public.notes (owner_org_id, body, related_type, related_id, author_id)
        VALUES (${partner}, 'x', 'crm_account', ${foreign}, ${owner})`,
      ),
    ).rejects.toThrow(RLS_ERROR);
    await expect(
      asUser(
        sql,
        owner,
        (
          tx,
        ) => tx`INSERT INTO public.tasks (owner_org_id, title, related_type, related_id, created_by)
        VALUES (${partner}, 'x', 'crm_account', ${foreign}, ${owner})`,
      ),
    ).rejects.toThrow(RLS_ERROR);
  });

  it("only owners and admins delete a company, which removes its tasks and notes", async () => {
    const account = await addAccount(owner, partner, "За триене ООД");
    await asUser(sql, owner, async (tx) => {
      await tx`INSERT INTO public.tasks (owner_org_id, title, related_type, related_id, created_by)
        VALUES (${partner}, 'Задача', 'crm_account', ${account}, ${owner})`;
      await tx`INSERT INTO public.notes (owner_org_id, body, related_type, related_id, author_id)
        VALUES (${partner}, 'Бележка', 'crm_account', ${account}, ${owner})`;
    });
    const byOperator = await asUser(
      sql,
      operator,
      (tx) => tx`DELETE FROM public.crm_accounts WHERE id = ${account} RETURNING id`,
    );
    expect(byOperator).toHaveLength(0);
    const byOwner = await asUser(
      sql,
      owner,
      (tx) => tx`DELETE FROM public.crm_accounts WHERE id = ${account} RETURNING id`,
    );
    expect(byOwner).toHaveLength(1);
    const [left] =
      await sql`SELECT (SELECT count(*) FROM public.tasks WHERE related_id = ${account})
      + (SELECT count(*) FROM public.notes WHERE related_id = ${account}) AS n`;
    expect(Number(left!.n)).toBe(0);
  });

  it("a company cannot move to another workspace or be linked by hand", async () => {
    const account = await addAccount(owner, partner, "Неподвижен ООД");
    await expect(
      asUser(
        sql,
        owner,
        (tx) => tx`UPDATE public.crm_accounts SET linked_org_id = ${sme} WHERE id = ${account}`,
      ),
    ).rejects.toThrow(/crm_link_is_fixed/);
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`UPDATE public.crm_accounts SET owner_org_id = ${otherPartner} WHERE id = ${account}`,
      ),
    ).rejects.toThrow(/row-level security|crm_owner_is_fixed/);
  });
});
