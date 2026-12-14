// Bank statement imports (step 1.2): who can import, see and remove transactions.
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, assignAllSections, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;
const HASH = "a".repeat(64);

describe.skipIf(!TEST_DATABASE_URL)("bank imports and transactions", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let contributor: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let importA: string;
  let importB: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const newImport = (userId: string, org: string) =>
    asUser(sql, userId, async (tx) => {
      const [r] = await tx`
        INSERT INTO public.imports (organization_id, file_name, file_hash, file_size, format, status, rows_total, created_by)
        VALUES (${org}, 'statement.csv', ${HASH}, 1200, 'csv', 'completed', 3, ${userId})
        RETURNING id`;
      return r!.id as string;
    });
  const insertTx = (tx: postgres.TransactionSql, org: string, imp: string | null, hash: string) =>
    tx`INSERT INTO public.transactions (organization_id, import_id, booked_at, amount, currency, amount_eur, direction, description, dedupe_hash)
       VALUES (${org}, ${imp}, '2026-03-31', '120.50', 'EUR', '120.50', 'out', 'Shell Bulgaria fuel', ${hash})
       ON CONFLICT (organization_id, dedupe_hash) DO NOTHING
       RETURNING id`;

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    contributor = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${orgA}, ${contributor}, 'contributor'), (${orgA}, ${viewer}, 'viewer')`;
    await assignAllSections(sql, orgA, contributor);
    importA = await newImport(contributor, orgA);
    importB = await newImport(stranger, orgB);
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("contributors import transactions, and a repeated row is skipped", async () => {
    const first = await asUser(sql, contributor, (tx) => insertTx(tx, orgA, importA, "h1"));
    const again = await asUser(sql, contributor, (tx) => insertTx(tx, orgA, importA, "h1"));
    expect(first).toHaveLength(1);
    expect(again).toHaveLength(0);
  });

  it("viewers see transactions but cannot import", async () => {
    const rows = await asUser(sql, viewer, (tx) => tx`SELECT dedupe_hash FROM public.transactions`);
    expect(rows.map((r) => r.dedupe_hash)).toEqual(["h1"]);
    await expect(asUser(sql, viewer, (tx) => insertTx(tx, orgA, importA, "h2"))).rejects.toThrow(
      RLS_ERROR,
    );
    await expect(newImport(viewer, orgA)).rejects.toThrow(RLS_ERROR);
  });

  it("other companies and grantees never see the transactions", async () => {
    // Even with an access grant (e.g. to a bank), raw transactions stay private for now.
    await sql`INSERT INTO public.access_grants (grantor_org_id, grantee_org_id, scope) VALUES (${orgA}, ${orgB}, 'full')`;
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.transactions WHERE organization_id = ${orgA}`,
    );
    expect(seen).toHaveLength(0);
    const imports = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.imports WHERE organization_id = ${orgA}`,
    );
    expect(imports).toHaveLength(0);
  });

  it("a transaction cannot be attached to another company's import", async () => {
    await expect(
      asUser(sql, contributor, (tx) => insertTx(tx, orgA, importB, "h3")),
    ).rejects.toThrow(RLS_ERROR);
  });

  it("rejects impossible values", async () => {
    await expect(
      sql`INSERT INTO public.transactions (organization_id, booked_at, amount, currency, direction, dedupe_hash)
          VALUES (${orgA}, '2026-01-01', '-5', 'EUR', 'out', 'neg')`,
    ).rejects.toThrow(/transactions_amount_positive/);
    await expect(
      sql`INSERT INTO public.transactions (organization_id, booked_at, amount, currency, direction, dedupe_hash)
          VALUES (${orgA}, '2026-01-01', '5', 'euro', 'out', 'cur')`,
    ).rejects.toThrow(/transactions_currency_format/);
    await expect(
      sql`UPDATE public.imports SET rows_imported = 10 WHERE id = ${importA}`,
    ).rejects.toThrow(/imports_counts_valid/);
  });

  it("global templates are readable, but only a company's own can be written", async () => {
    await sql`INSERT INTO public.import_templates (name, header_signature, column_map, date_format)
              VALUES ('Global test bank', 'date|amount', '{}', 'dd.MM.yyyy')`;
    const seen = await asUser(sql, viewer, (tx) => tx`SELECT name FROM public.import_templates`);
    expect(seen.map((r) => r.name)).toEqual(["Global test bank"]);
    await expect(
      asUser(
        sql,
        contributor,
        (
          tx,
        ) => tx`INSERT INTO public.import_templates (name, header_signature, column_map, date_format)
                 VALUES ('Sneaky global', 'x', '{}', 'dd.MM.yyyy')`,
      ),
    ).rejects.toThrow(RLS_ERROR);
    await asUser(
      sql,
      contributor,
      (
        tx,
      ) => tx`INSERT INTO public.import_templates (organization_id, name, header_signature, column_map, date_format)
               VALUES (${orgA}, 'Our bank', 'date|amount', '{}', 'dd.MM.yyyy')`,
    );
    const others = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT name FROM public.import_templates WHERE organization_id IS NOT NULL`,
    );
    expect(others).toHaveLength(0);
  });

  it("only owners and admins delete an import, and its transactions go with it", async () => {
    const tried = await asUser(
      sql,
      contributor,
      (tx) => tx`DELETE FROM public.imports WHERE id = ${importA} RETURNING id`,
    );
    expect(tried).toHaveLength(0);
    await asUser(sql, owner, (tx) => tx`DELETE FROM public.imports WHERE id = ${importA}`);
    const [left] =
      await sql`SELECT count(*)::int AS n FROM public.transactions WHERE organization_id = ${orgA}`;
    expect(left!.n).toBe(0);
  });
});
