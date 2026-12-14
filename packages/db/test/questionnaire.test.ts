// Questionnaire answers, their history and evidence files (step 2.1).
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, setupDatabase, TEST_DATABASE_URL } from "./db";

const RLS_ERROR = /row-level security/;

describe.skipIf(!TEST_DATABASE_URL)("questionnaire", () => {
  let sql: postgres.Sql;
  let teardown: () => Promise<void>;
  let owner: string;
  let contributor: string;
  let viewer: string;
  let stranger: string;
  let orgA: string;
  let orgB: string;
  let contributorMembership: string;

  const createOrg = (userId: string, name: string) =>
    asUser(sql, userId, async (tx) => {
      const [row] = await tx`SELECT public.create_organization(${name}, 'sme') AS id`;
      return row!.id as string;
    });
  const save = (userId: string, org: string, code: string, value: unknown, status = "complete") =>
    asUser(
      sql,
      userId,
      (tx) => tx`
        INSERT INTO public.questionnaire_answers (organization_id, reporting_year, datapoint_code, value, status, updated_by)
        VALUES (${org}, 2025, ${code}, ${JSON.stringify(value)}::jsonb, ${status}, ${userId})
        ON CONFLICT (organization_id, catalogue_id, reporting_year, datapoint_code)
        DO UPDATE SET value = excluded.value, status = excluded.status, reason = NULL, updated_by = excluded.updated_by
        RETURNING id`,
    );
  const evidence = (userId: string, org: string, path?: string) =>
    asUser(
      sql,
      userId,
      (tx) => tx`
        INSERT INTO public.evidence_files (organization_id, reporting_year, section_code, storage_path, file_name, content_type, size_bytes, sha256, uploaded_by)
        VALUES (${org}, 2025, 'B6', ${path ?? `${org}/2025/B6/${crypto.randomUUID()}`}, 'water-bill.pdf', 'application/pdf', 2048, ${"b".repeat(64)}, ${userId})
        RETURNING id, storage_path`,
    );

  beforeAll(async () => {
    ({ sql, teardown } = await setupDatabase());
    owner = await createUser(sql);
    contributor = await createUser(sql);
    viewer = await createUser(sql);
    stranger = await createUser(sql);
    orgA = await createOrg(owner, "A Logistics OOD");
    orgB = await createOrg(stranger, "B Trade EOOD");
    const rows = await sql`INSERT INTO public.memberships (organization_id, user_id, role) VALUES
      (${orgA}, ${contributor}, 'contributor'), (${orgA}, ${viewer}, 'viewer') RETURNING id, user_id`;
    contributorMembership = rows.find((r) => r.user_id === contributor)!.id as string;
  });

  afterAll(async () => {
    await teardown?.();
  });

  it("owners answer, and every change is kept in the history", async () => {
    await save(owner, orgA, "B6.withdrawal_m3", "120.5");
    await save(owner, orgA, "B6.withdrawal_m3", "130");
    await save(owner, orgA, "B6.withdrawal_m3", "130"); // unchanged: no new history row
    const history = await asUser(
      sql,
      viewer,
      (tx) =>
        tx`SELECT value FROM public.questionnaire_answer_history WHERE datapoint_code = 'B6.withdrawal_m3' ORDER BY changed_at, id`,
    );
    expect(history.map((h) => h.value)).toEqual(["120.5", "130"]);
  });

  it("viewers and other companies cannot answer, and others never see the answers", async () => {
    await expect(save(viewer, orgA, "B9.accidents", "0")).rejects.toThrow(RLS_ERROR);
    await expect(save(stranger, orgA, "B9.accidents", "0")).rejects.toThrow(RLS_ERROR);
    const seen = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM public.questionnaire_answers WHERE organization_id = ${orgA}`,
    );
    expect(seen).toHaveLength(0);
  });

  it("contributors need the questionnaire section", async () => {
    await expect(save(contributor, orgA, "B9.accidents", "0")).rejects.toThrow(RLS_ERROR);
    await sql`INSERT INTO public.section_assignments (organization_id, membership_id, section)
              VALUES (${orgA}, ${contributorMembership}, 'questionnaire')`;
    await expect(save(contributor, orgA, "B9.accidents", "0")).resolves.toHaveLength(1);
  });

  it("not applicable needs a reason and carries no value", async () => {
    const mark = (reason: string | null, value: unknown) =>
      asUser(
        sql,
        owner,
        (tx) => tx`
          INSERT INTO public.questionnaire_answers (organization_id, reporting_year, datapoint_code, value, status, reason, updated_by)
          VALUES (${orgA}, 2025, 'B11.convictions', ${value === null ? null : JSON.stringify(value)}::jsonb, 'not_applicable', ${reason}, ${owner})`,
      );
    await expect(mark(null, null)).rejects.toThrow(/questionnaire_answers_reason/);
    await expect(mark("  ", null)).rejects.toThrow(/questionnaire_answers_reason/);
    await expect(mark("No convictions", "2")).rejects.toThrow(/questionnaire_answers_reason/);
    await expect(mark("No convictions or fines in 2025", null)).resolves.toBeDefined();
  });

  it("an answer cannot be moved to another company, year or datapoint", async () => {
    await expect(
      asUser(
        sql,
        owner,
        (tx) =>
          tx`UPDATE public.questionnaire_answers SET reporting_year = 2024, updated_by = ${owner} WHERE datapoint_code = 'B6.withdrawal_m3'`,
      ),
    ).rejects.toThrow(/answer_identity_is_fixed/);
  });

  it("the history cannot be changed or deleted", async () => {
    await expect(sql`UPDATE public.questionnaire_answer_history SET value = '"1"'`).rejects.toThrow(
      /append_only/,
    );
    await expect(sql`DELETE FROM public.questionnaire_answer_history`).rejects.toThrow(
      /append_only/,
    );
  });

  it("evidence files: members upload into their own company's folder only", async () => {
    const [file] = await evidence(owner, orgA);
    expect(file!.storage_path).toMatch(new RegExp(`^${orgA}/2025/B6/`));
    await expect(evidence(owner, orgA, `${orgB}/2025/B6/x`)).rejects.toThrow(/evidence_files_path/);
    await expect(evidence(viewer, orgA)).rejects.toThrow(RLS_ERROR);
    await expect(evidence(stranger, orgA)).rejects.toThrow(RLS_ERROR);
  });

  it("storage objects follow the same rules", async () => {
    const put = (userId: string, path: string) =>
      asUser(
        sql,
        userId,
        (tx) =>
          tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('evidence', ${path}) RETURNING id`,
      );
    const path = `${orgA}/2025/B6/${crypto.randomUUID()}`;
    await expect(put(owner, path)).resolves.toHaveLength(1);
    await expect(put(viewer, `${orgA}/2025/B6/${crypto.randomUUID()}`)).rejects.toThrow(RLS_ERROR);
    await expect(put(stranger, `${orgA}/2025/B6/${crypto.randomUUID()}`)).rejects.toThrow(
      RLS_ERROR,
    );
    await expect(put(owner, `not-a-uuid/2025/B6/x`)).rejects.toThrow(RLS_ERROR);
    const seenByStranger = await asUser(
      sql,
      stranger,
      (tx) => tx`SELECT id FROM storage.objects WHERE name = ${path}`,
    );
    expect(seenByStranger).toHaveLength(0);
  });

  it("only the uploader or an owner/admin removes a file", async () => {
    const [file] = await evidence(contributor, orgA);
    const del = (userId: string) =>
      asUser(
        sql,
        userId,
        (tx) => tx`DELETE FROM public.evidence_files WHERE id = ${file!.id} RETURNING id`,
      );
    await expect(del(viewer)).resolves.toHaveLength(0);
    await expect(del(owner)).resolves.toHaveLength(1);
  });

  it("uploads need a plan or a running trial", async () => {
    await sql`UPDATE public.subscriptions SET trial_ends_at = now() - interval '1 day' WHERE organization_id = ${orgA}`;
    await expect(evidence(owner, orgA)).rejects.toThrow(/plan_required/);
    // Typing answers stays possible, so work is never lost.
    await expect(save(owner, orgA, "B10.training_hours", "8")).resolves.toHaveLength(1);
  });
});
