-- Questionnaire (step 2.1): who can read and answer, the answer history, and evidence files.
-- Members read; owners, admins, operators and contributors with the "questionnaire" section answer.
-- 'questionnaire' was added to work_section in 0021 (same transaction), so it is compared as text.

CREATE POLICY questionnaire_answers_select ON public.questionnaire_answers FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY questionnaire_answers_insert ON public.questionnaire_answers FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{questionnaire}')
    AND updated_by = (SELECT auth.uid())
  );
--> statement-breakpoint
CREATE POLICY questionnaire_answers_update ON public.questionnaire_answers FOR UPDATE TO authenticated
  USING (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{questionnaire}')
  )
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{questionnaire}')
    AND updated_by = (SELECT auth.uid())
  );
--> statement-breakpoint

-- An answer keeps its identity: organisation, year and datapoint never change.
CREATE FUNCTION private.answers_keep_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.organization_id <> OLD.organization_id OR NEW.catalogue_id <> OLD.catalogue_id
     OR NEW.reporting_year <> OLD.reporting_year OR NEW.datapoint_code <> OLD.datapoint_code THEN
    RAISE EXCEPTION 'answer_identity_is_fixed' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_answers_identity BEFORE UPDATE ON public.questionnaire_answers
  FOR EACH ROW EXECUTE FUNCTION private.answers_keep_identity();
--> statement-breakpoint

-- History: one row per insert or change, written here; never changed afterwards.
CREATE FUNCTION private.answers_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.value IS NOT DISTINCT FROM OLD.value
     AND NEW.status = OLD.status AND NEW.reason IS NOT DISTINCT FROM OLD.reason THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.questionnaire_answer_history
    (organization_id, answer_id, catalogue_id, reporting_year, datapoint_code, value, status, reason, changed_by)
  VALUES
    (NEW.organization_id, NEW.id, NEW.catalogue_id, NEW.reporting_year, NEW.datapoint_code,
     NEW.value, NEW.status, NEW.reason, NEW.updated_by);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.answers_history() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER questionnaire_answers_history AFTER INSERT OR UPDATE ON public.questionnaire_answers
  FOR EACH ROW EXECUTE FUNCTION private.answers_history();
--> statement-breakpoint

CREATE POLICY questionnaire_answer_history_select ON public.questionnaire_answer_history
  FOR SELECT TO authenticated USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE FUNCTION private.history_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- Rows go only with their organisation (cascade).
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.organizations o WHERE o.id = OLD.organization_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'answer_history_is_append_only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_answer_history_guard BEFORE UPDATE OR DELETE
  ON public.questionnaire_answer_history FOR EACH ROW EXECUTE FUNCTION private.history_guard();
--> statement-breakpoint

-- ── Evidence files ──────────────────────────────────────────────────────────────
CREATE POLICY evidence_files_select ON public.evidence_files FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY evidence_files_insert ON public.evidence_files FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{questionnaire}')
    AND uploaded_by = (SELECT auth.uid())
  );
--> statement-breakpoint
-- Owners and admins remove any file; others only their own.
CREATE POLICY evidence_files_delete ON public.evidence_files FOR DELETE TO authenticated
  USING (
    private.has_role(organization_id, '{owner,admin}')
    OR (
      uploaded_by = (SELECT auth.uid())
      AND private.has_role(organization_id, '{owner,admin,contributor}')
      AND private.section_allowed(organization_id, '{questionnaire}')
    )
  );
--> statement-breakpoint
CREATE TRIGGER evidence_files_require_plan BEFORE INSERT ON public.evidence_files
  FOR EACH ROW EXECUTE FUNCTION private.require_paid_access();
--> statement-breakpoint

-- ── Storage: private bucket "evidence", path <organization_id>/<year>/<section>/<file id> ────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('evidence', 'evidence', false, 10485760, ARRAY[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/csv', 'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/msword'
])
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

-- The organisation id from the first folder of a path, or NULL when it is not a uuid.
CREATE FUNCTION private.evidence_org(path text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN split_part(path, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN split_part(path, '/', 1)::uuid END;
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.evidence_org(text) TO authenticated;
--> statement-breakpoint

CREATE POLICY evidence_objects_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'evidence' AND private.has_role(private.evidence_org(name)));
--> statement-breakpoint
CREATE POLICY evidence_objects_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence'
    AND private.has_role(private.evidence_org(name), '{owner,admin,contributor}')
    AND private.section_allowed(private.evidence_org(name), '{questionnaire}')
  );
--> statement-breakpoint
-- A stored file can be removed once its evidence_files row is gone (the app deletes the row first).
CREATE POLICY evidence_objects_delete ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'evidence'
    AND private.has_role(private.evidence_org(name), '{owner,admin,contributor}')
    AND NOT EXISTS (SELECT 1 FROM public.evidence_files f WHERE f.storage_path = name)
  );
