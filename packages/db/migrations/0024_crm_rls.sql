-- CRM (step 2.3): who can see and change accounts, contacts, tasks and notes, the default
-- pipeline, and the timeline (activities), which only these triggers write.
--
-- The CRM is for partner, bank and buyer workspaces, not for SMEs. Every member reads;
-- owners, admins, operators and contributors change (operator is included by private.has_role).

-- ── Helpers ──────────────────────────────────────────────────────────────────
CREATE FUNCTION private.crm_access(org uuid, roles public.membership_role[] DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(org, roles)
    AND EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = org AND o.type <> 'sme');
$$;
--> statement-breakpoint
CREATE FUNCTION private.crm_stage_in_org(stage uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT stage IS NULL OR EXISTS (
    SELECT 1 FROM public.crm_stages s WHERE s.id = stage AND s.owner_org_id = org);
$$;
--> statement-breakpoint
CREATE FUNCTION private.crm_account_in_org(account uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.crm_accounts a WHERE a.id = account AND a.owner_org_id = org);
$$;
--> statement-breakpoint
CREATE FUNCTION private.crm_related_in_org(rtype public.crm_related_type, rid uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN rtype IS NULL THEN rid IS NULL
    WHEN rtype = 'crm_account' THEN private.crm_account_in_org(rid, org)
    WHEN rtype = 'crm_contact' THEN EXISTS (
      SELECT 1 FROM public.crm_contacts c WHERE c.id = rid AND c.owner_org_id = org)
    ELSE false
  END;
$$;
--> statement-breakpoint
-- A relationship manager or task assignee must be an active member of the workspace.
CREATE FUNCTION private.is_member_of(person uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT person IS NULL OR EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = person AND m.organization_id = org AND m.status = 'active');
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_access(uuid, public.membership_role[]) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_stage_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_account_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_related_in_org(public.crm_related_type, uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_member_of(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.crm_access(uuid, public.membership_role[]) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.crm_stage_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.crm_account_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.crm_related_in_org(public.crm_related_type, uuid, uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_member_of(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- ── Default pipeline ─────────────────────────────────────────────────────────
-- Every partner, bank and buyer workspace gets the default stages from docs/plan/02 (M11).
CREATE FUNCTION private.crm_ensure_default_pipeline(org uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  p uuid;
BEGIN
  IF (SELECT o.type FROM public.organizations o WHERE o.id = org) IS DISTINCT FROM 'sme'
     AND NOT EXISTS (SELECT 1 FROM public.crm_pipelines x WHERE x.owner_org_id = org AND x.is_default)
  THEN
    INSERT INTO public.crm_pipelines (owner_org_id, name, is_default)
      VALUES (org, 'default', true) RETURNING id INTO p;
    INSERT INTO public.crm_stages (pipeline_id, owner_org_id, key, name_bg, name_en, position, kind)
    VALUES
      (p, org, 'invited', 'Поканена', 'Invited', 1, 'open'),
      (p, org, 'onboarding', 'Регистрация', 'Onboarding', 2, 'open'),
      (p, org, 'collecting', 'Събиране на данни', 'Collecting data', 3, 'open'),
      (p, org, 'in_review', 'В преглед', 'In review', 4, 'open'),
      (p, org, 'report_issued', 'Издаден отчет', 'Report issued', 5, 'closed'),
      (p, org, 'renewal_due', 'Предстои подновяване', 'Renewal due', 6, 'open');
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_ensure_default_pipeline(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION private.crm_create_default_pipeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.crm_ensure_default_pipeline(NEW.id);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organizations_crm_pipeline AFTER INSERT OR UPDATE OF type ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.crm_create_default_pipeline();
--> statement-breakpoint
-- Existing partner, bank and buyer workspaces get theirs now.
SELECT private.crm_ensure_default_pipeline(o.id) FROM public.organizations o WHERE o.type <> 'sme';
--> statement-breakpoint

-- ── Pipelines and stages: read only for now (editing stages comes later) ─────
CREATE POLICY crm_pipelines_select ON public.crm_pipelines FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
CREATE POLICY crm_stages_select ON public.crm_stages FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint

-- ── Accounts ─────────────────────────────────────────────────────────────────
CREATE POLICY crm_accounts_select ON public.crm_accounts FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
CREATE POLICY crm_accounts_insert ON public.crm_accounts FOR INSERT TO authenticated
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND created_by = (SELECT auth.uid())
    AND linked_org_id IS NULL
    AND private.crm_stage_in_org(stage_id, owner_org_id)
    AND private.is_member_of(relationship_manager_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY crm_accounts_update ON public.crm_accounts FOR UPDATE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin,contributor}'))
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND private.crm_stage_in_org(stage_id, owner_org_id)
    AND private.is_member_of(relationship_manager_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY crm_accounts_delete ON public.crm_accounts FOR DELETE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin}'));
--> statement-breakpoint

-- ── Contacts ─────────────────────────────────────────────────────────────────
CREATE POLICY crm_contacts_select ON public.crm_contacts FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
CREATE POLICY crm_contacts_insert ON public.crm_contacts FOR INSERT TO authenticated
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND created_by = (SELECT auth.uid())
    AND private.crm_account_in_org(account_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY crm_contacts_update ON public.crm_contacts FOR UPDATE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin,contributor}'))
  WITH CHECK (private.crm_access(owner_org_id, '{owner,admin,contributor}'));
--> statement-breakpoint
CREATE POLICY crm_contacts_delete ON public.crm_contacts FOR DELETE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin,contributor}'));
--> statement-breakpoint

-- ── Tasks ────────────────────────────────────────────────────────────────────
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND created_by = (SELECT auth.uid())
    AND private.crm_related_in_org(related_type, related_id, owner_org_id)
    AND private.is_member_of(assignee_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin,contributor}'))
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND private.crm_related_in_org(related_type, related_id, owner_org_id)
    AND private.is_member_of(assignee_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated
  USING (private.crm_access(owner_org_id, '{owner,admin,contributor}'));
--> statement-breakpoint

-- ── Notes: the author edits; the author or an owner/admin deletes ────────────
CREATE POLICY notes_select ON public.notes FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
CREATE POLICY notes_insert ON public.notes FOR INSERT TO authenticated
  WITH CHECK (
    private.crm_access(owner_org_id, '{owner,admin,contributor}')
    AND author_id = (SELECT auth.uid())
    AND private.crm_related_in_org(related_type, related_id, owner_org_id)
  );
--> statement-breakpoint
CREATE POLICY notes_update ON public.notes FOR UPDATE TO authenticated
  USING (author_id = (SELECT auth.uid()) AND private.crm_access(owner_org_id, '{owner,admin,contributor}'))
  WITH CHECK (author_id = (SELECT auth.uid()) AND private.crm_access(owner_org_id, '{owner,admin,contributor}'));
--> statement-breakpoint
CREATE POLICY notes_delete ON public.notes FOR DELETE TO authenticated
  USING (
    (author_id = (SELECT auth.uid()) AND private.crm_access(owner_org_id, '{owner,admin,contributor}'))
    OR private.crm_access(owner_org_id, '{owner,admin}')
  );
--> statement-breakpoint

-- ── Fixed identity and updated_at ────────────────────────────────────────────
-- A row never moves to another workspace, and a contact, task or note never moves to another
-- company (that would rewrite the timeline).
CREATE FUNCTION private.crm_keep_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  by_user boolean := current_user IN ('authenticated', 'anon');
BEGIN
  IF NEW.owner_org_id <> OLD.owner_org_id THEN
    RAISE EXCEPTION 'crm_owner_is_fixed' USING ERRCODE = 'check_violation';
  END IF;
  -- Each table's columns are read in its own branch (plpgsql checks every field it reads).
  IF TG_TABLE_NAME = 'crm_accounts' THEN
    IF by_user AND NEW.linked_org_id IS DISTINCT FROM OLD.linked_org_id THEN
      -- Linking to the company's own organisation happens through a data request (step 2.4).
      RAISE EXCEPTION 'crm_link_is_fixed' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'crm_contacts' THEN
    IF NEW.account_id <> OLD.account_id THEN
      RAISE EXCEPTION 'crm_contact_account_is_fixed' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    -- Removing a contact moves its tasks and notes to the company; that runs as the table owner.
    IF by_user AND (NEW.related_type IS DISTINCT FROM OLD.related_type
                    OR NEW.related_id IS DISTINCT FROM OLD.related_id) THEN
      RAISE EXCEPTION 'crm_related_is_fixed' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION private.notes_keep_author() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.author_id IS DISTINCT FROM OLD.author_id THEN
    RAISE EXCEPTION 'crm_author_is_fixed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER notes_author BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION private.notes_keep_author();
--> statement-breakpoint
CREATE FUNCTION private.tasks_completed_on_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.completed_at := CASE WHEN NEW.status = 'done' THEN coalesce(OLD.completed_at, now()) END;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER tasks_completed_update BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.tasks_completed_on_update();
--> statement-breakpoint
CREATE TRIGGER crm_accounts_identity BEFORE UPDATE ON public.crm_accounts
  FOR EACH ROW EXECUTE FUNCTION private.crm_keep_identity();
--> statement-breakpoint
CREATE TRIGGER crm_contacts_identity BEFORE UPDATE ON public.crm_contacts
  FOR EACH ROW EXECUTE FUNCTION private.crm_keep_identity();
--> statement-breakpoint
CREATE TRIGGER tasks_identity BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.crm_keep_identity();
--> statement-breakpoint
CREATE TRIGGER notes_identity BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION private.crm_keep_identity();
--> statement-breakpoint
CREATE FUNCTION private.tasks_completed_on_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() END;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER tasks_completed BEFORE INSERT ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.tasks_completed_on_insert();
--> statement-breakpoint

-- ── Timeline (activities) ────────────────────────────────────────────────────
-- Generated here from the changes themselves, so it cannot be typed by hand or edited.
CREATE POLICY activities_select ON public.activities FOR SELECT TO authenticated
  USING (private.crm_access(owner_org_id));
--> statement-breakpoint
-- destructive-ok: takes write rights away from app users on the new, empty timeline table; no rows change.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.activities FROM authenticated, anon;
--> statement-breakpoint
CREATE FUNCTION private.activities_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'activities_are_append_only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER activities_guard BEFORE UPDATE OR DELETE ON public.activities
  FOR EACH ROW EXECUTE FUNCTION private.activities_guard();
--> statement-breakpoint

-- The company a contact, task or note belongs to (the timeline is per company).
CREATE FUNCTION private.crm_account_of(rtype public.crm_related_type, rid uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN rtype = 'crm_account' THEN rid
    WHEN rtype = 'crm_contact' THEN (SELECT c.account_id FROM public.crm_contacts c WHERE c.id = rid)
  END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_account_of(public.crm_related_type, uuid) FROM PUBLIC;
--> statement-breakpoint

CREATE FUNCTION private.crm_activity(org uuid, account uuid, kind text, payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF account IS NULL THEN
    RETURN;
  END IF;
  -- clock_timestamp(), not now(): several changes in one transaction keep their order.
  INSERT INTO public.activities (owner_org_id, type, actor_user_id, actor_org_id, related_type, related_id, payload, occurred_at)
    VALUES (org, kind, (SELECT auth.uid()), org, 'crm_account', account, payload, clock_timestamp());
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.crm_activity(uuid, uuid, text, jsonb) FROM PUBLIC;
--> statement-breakpoint

CREATE FUNCTION private.crm_accounts_timeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  changed text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id, 'account.created',
      jsonb_build_object('name', NEW.name, 'stageId', NEW.stage_id));
    RETURN NULL;
  END IF;
  IF NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id, 'account.stage_changed',
      jsonb_build_object('from', OLD.stage_id, 'to', NEW.stage_id));
  END IF;
  IF NEW.relationship_manager_id IS DISTINCT FROM OLD.relationship_manager_id THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id, 'account.manager_changed',
      jsonb_build_object('from', OLD.relationship_manager_id, 'to', NEW.relationship_manager_id));
  END IF;
  IF NEW.tags IS DISTINCT FROM OLD.tags THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id, 'account.tags_changed',
      jsonb_build_object(
        'added', to_jsonb(ARRAY(SELECT unnest(NEW.tags) EXCEPT SELECT unnest(OLD.tags))),
        'removed', to_jsonb(ARRAY(SELECT unnest(OLD.tags) EXCEPT SELECT unnest(NEW.tags)))));
  END IF;
  IF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id,
      CASE WHEN NEW.archived_at IS NULL THEN 'account.restored' ELSE 'account.archived' END, '{}');
  END IF;
  IF NEW.name IS DISTINCT FROM OLD.name THEN changed := array_append(changed, 'name'); END IF;
  IF NEW.eik IS DISTINCT FROM OLD.eik THEN changed := array_append(changed, 'eik'); END IF;
  IF NEW.nace_code IS DISTINCT FROM OLD.nace_code THEN changed := array_append(changed, 'nace'); END IF;
  IF NEW.size_band IS DISTINCT FROM OLD.size_band THEN changed := array_append(changed, 'size'); END IF;
  IF NEW.city IS DISTINCT FROM OLD.city THEN changed := array_append(changed, 'city'); END IF;
  IF NEW.website IS DISTINCT FROM OLD.website THEN changed := array_append(changed, 'website'); END IF;
  IF cardinality(changed) > 0 THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.id, 'account.updated',
      jsonb_build_object('fields', to_jsonb(changed)));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_accounts_timeline AFTER INSERT OR UPDATE ON public.crm_accounts
  FOR EACH ROW EXECUTE FUNCTION private.crm_accounts_timeline();
--> statement-breakpoint

CREATE FUNCTION private.crm_contacts_timeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.crm_activity(NEW.owner_org_id, NEW.account_id, 'contact.added',
      jsonb_build_object('contactId', NEW.id, 'name', NEW.full_name));
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.full_name, NEW.email, NEW.phone, NEW.role, NEW.locale)
       IS DISTINCT FROM (OLD.full_name, OLD.email, OLD.phone, OLD.role, OLD.locale) THEN
      PERFORM private.crm_activity(NEW.owner_org_id, NEW.account_id, 'contact.updated',
        jsonb_build_object('contactId', NEW.id, 'name', NEW.full_name));
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.crm_accounts a WHERE a.id = OLD.account_id) THEN
    -- Only the name is kept, so a removed person's email and phone are gone for good.
    PERFORM private.crm_activity(OLD.owner_org_id, OLD.account_id, 'contact.removed',
      jsonb_build_object('name', OLD.full_name));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_contacts_timeline AFTER INSERT OR UPDATE OR DELETE ON public.crm_contacts
  FOR EACH ROW EXECUTE FUNCTION private.crm_contacts_timeline();
--> statement-breakpoint

CREATE FUNCTION private.tasks_timeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  account uuid := private.crm_account_of(NEW.related_type, NEW.related_id);
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.crm_activity(NEW.owner_org_id, account, 'task.created',
      jsonb_build_object('taskId', NEW.id, 'title', NEW.title, 'due', NEW.due_date,
                         'assignee', NEW.assignee_id));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM private.crm_activity(NEW.owner_org_id, account,
      CASE WHEN NEW.status = 'done' THEN 'task.completed' ELSE 'task.reopened' END,
      jsonb_build_object('taskId', NEW.id, 'title', NEW.title));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER tasks_timeline AFTER INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.tasks_timeline();
--> statement-breakpoint

CREATE FUNCTION private.notes_timeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.crm_activity(NEW.owner_org_id,
    private.crm_account_of(NEW.related_type, NEW.related_id), 'note.added',
    jsonb_build_object('noteId', NEW.id));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER notes_timeline AFTER INSERT ON public.notes
  FOR EACH ROW EXECUTE FUNCTION private.notes_timeline();
--> statement-breakpoint

-- Deleting a company also deletes its tasks and notes (contacts go by foreign key).
CREATE FUNCTION private.crm_account_cleanup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.tasks t WHERE t.owner_org_id = OLD.owner_org_id
    AND ((t.related_type = 'crm_account' AND t.related_id = OLD.id)
      OR (t.related_type = 'crm_contact' AND t.related_id IN (
        SELECT c.id FROM public.crm_contacts c WHERE c.account_id = OLD.id)));
  DELETE FROM public.notes n WHERE n.owner_org_id = OLD.owner_org_id
    AND ((n.related_type = 'crm_account' AND n.related_id = OLD.id)
      OR (n.related_type = 'crm_contact' AND n.related_id IN (
        SELECT c.id FROM public.crm_contacts c WHERE c.account_id = OLD.id)));
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_accounts_cleanup BEFORE DELETE ON public.crm_accounts
  FOR EACH ROW EXECUTE FUNCTION private.crm_account_cleanup();
--> statement-breakpoint
-- Tasks and notes about a removed contact stay on the company.
CREATE FUNCTION private.crm_contact_cleanup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.tasks t SET related_type = 'crm_account', related_id = OLD.account_id
    WHERE t.related_type = 'crm_contact' AND t.related_id = OLD.id;
  UPDATE public.notes n SET related_type = 'crm_account', related_id = OLD.account_id
    WHERE n.related_type = 'crm_contact' AND n.related_id = OLD.id;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_contacts_cleanup BEFORE DELETE ON public.crm_contacts
  FOR EACH ROW EXECUTE FUNCTION private.crm_contact_cleanup();
