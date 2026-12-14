-- Roles (step 1.10, docs/plan/10-roles-permissions.md).
-- 1. operator: does the data work in every section, like a contributor without limits. Every policy
--    that lets contributors edit data now lets operators too (private.has_role below).
-- 2. Contributors edit only the sections assigned to them: restrictive policies on the data tables.
-- 3. audit_log: who changed members, roles, invitations, section assignments and access grants.
-- The new enum value 'operator' is compared as text here, because Postgres does not allow a value
-- added in the same transaction to be used as an enum constant.

-- ── operator ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.has_role(org uuid, roles public.membership_role[] DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND (
        roles IS NULL
        OR m.role = ANY (roles)
        -- Operators may do everything contributors may (and more, through their own rules).
        OR (m.role::text = 'operator' AND 'contributor' = ANY (roles::text[]))
      )
  );
$$;
--> statement-breakpoint

-- ── section assignments ──────────────────────────────────────────────────────
-- True unless the current user is a contributor in this organisation without one of these
-- sections. Owners, admins and operators are never limited by sections.
CREATE FUNCTION private.section_allowed(org uuid, sections text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role::text = 'contributor'
      AND NOT EXISTS (
        SELECT 1 FROM public.section_assignments a
        WHERE a.membership_id = m.id AND a.section::text = ANY (sections)
      )
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.section_allowed(uuid, text[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.section_allowed(uuid, text[]) TO authenticated;
--> statement-breakpoint

CREATE FUNCTION private.membership_in_org(membership uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = membership AND m.organization_id = org);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.membership_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.membership_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

CREATE POLICY section_assignments_select ON public.section_assignments FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY section_assignments_insert ON public.section_assignments FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND private.membership_in_org(membership_id, organization_id)
    AND assigned_by = (SELECT auth.uid())
  );
--> statement-breakpoint
CREATE POLICY section_assignments_delete ON public.section_assignments FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

-- Existing contributors keep what they could do before: every section.
INSERT INTO public.section_assignments (organization_id, membership_id, section)
  SELECT m.organization_id, m.id, s.section
  FROM public.memberships m
  CROSS JOIN unnest(enum_range(NULL::public.work_section)) AS s(section)
  WHERE m.role::text = 'contributor'
  ON CONFLICT (membership_id, section) DO NOTHING;
--> statement-breakpoint

-- Restrictive policies: they add the section condition to the existing permissive ones.
CREATE POLICY imports_section_insert ON public.imports AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY imports_section_update ON public.imports AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY imports_section_delete ON public.imports AS RESTRICTIVE FOR DELETE TO authenticated
  USING (private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY import_templates_section_insert ON public.import_templates AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (organization_id IS NULL OR private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY import_templates_section_update ON public.import_templates AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (organization_id IS NULL OR private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY import_templates_section_delete ON public.import_templates AS RESTRICTIVE FOR DELETE TO authenticated
  USING (organization_id IS NULL OR private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
CREATE POLICY transactions_section_insert ON public.transactions AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
-- Reviewing categories updates the transaction too, so either section may update it.
CREATE POLICY transactions_section_update ON public.transactions AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.section_allowed(organization_id, '{bank_files,categories}'));
--> statement-breakpoint
CREATE POLICY transactions_section_delete ON public.transactions AS RESTRICTIVE FOR DELETE TO authenticated
  USING (private.section_allowed(organization_id, '{bank_files}'));
--> statement-breakpoint
-- Uploading a bank file categorises it automatically (rules and AI), so bank_files may add
-- automatic decisions; a person's own decision (source 'user') needs the categories section.
CREATE POLICY categorizations_section_insert ON public.categorizations AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    private.section_allowed(organization_id, '{categories}')
    OR (source <> 'user' AND private.section_allowed(organization_id, '{bank_files}'))
  );
--> statement-breakpoint
CREATE POLICY categorizations_section_update ON public.categorizations AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.section_allowed(organization_id, '{bank_files,categories}'));
--> statement-breakpoint
CREATE POLICY categorization_rules_section_insert ON public.categorization_rules AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{categories}'));
--> statement-breakpoint
CREATE POLICY categorization_rules_section_update ON public.categorization_rules AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.section_allowed(organization_id, '{categories}'));
--> statement-breakpoint
CREATE POLICY categorization_rules_section_delete ON public.categorization_rules AS RESTRICTIVE FOR DELETE TO authenticated
  USING (private.section_allowed(organization_id, '{categories}'));
--> statement-breakpoint
CREATE POLICY activity_records_section_insert ON public.activity_records AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{quantities}'));
--> statement-breakpoint
CREATE POLICY activity_records_section_update ON public.activity_records AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.section_allowed(organization_id, '{quantities}'));
--> statement-breakpoint
CREATE POLICY activity_records_section_delete ON public.activity_records AS RESTRICTIVE FOR DELETE TO authenticated
  USING (private.section_allowed(organization_id, '{quantities}'));
--> statement-breakpoint
CREATE POLICY calculation_runs_section_insert ON public.calculation_runs AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{footprint}'));
--> statement-breakpoint
CREATE POLICY emission_lines_section_insert ON public.emission_lines AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.section_allowed(organization_id, '{footprint}'));
--> statement-breakpoint

-- ── audit log ────────────────────────────────────────────────────────────────
CREATE POLICY audit_log_select ON public.audit_log FOR SELECT TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

CREATE FUNCTION private.audit_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- Rows go when their organisation is deleted (cascade); otherwise the log never changes.
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.organizations o WHERE o.id = OLD.organization_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_guard BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION private.audit_guard();
--> statement-breakpoint

CREATE FUNCTION private.audit(org uuid, action text, target uuid, details jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Nothing to log when the organisation itself is being deleted.
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = org) THEN
    RETURN;
  END IF;
  INSERT INTO public.audit_log (organization_id, actor_id, action, target_user_id, details)
    VALUES (org, (SELECT auth.uid()), action, target, coalesce(details, '{}'::jsonb));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.audit(uuid, text, uuid, jsonb) FROM PUBLIC;
--> statement-breakpoint

CREATE FUNCTION private.email_of(uid uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.email FROM auth.users u WHERE u.id = uid;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.email_of(uuid) FROM PUBLIC;
--> statement-breakpoint

CREATE FUNCTION private.audit_memberships() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.audit(NEW.organization_id, 'member.added', NEW.user_id,
      jsonb_build_object('role', NEW.role, 'email', private.email_of(NEW.user_id)));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      PERFORM private.audit(NEW.organization_id, 'member.role_changed', NEW.user_id,
        jsonb_build_object('from', OLD.role, 'to', NEW.role, 'email', private.email_of(NEW.user_id)));
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM private.audit(NEW.organization_id, 'member.status_changed', NEW.user_id,
        jsonb_build_object('from', OLD.status, 'to', NEW.status, 'email', private.email_of(NEW.user_id)));
    END IF;
  ELSE
    PERFORM private.audit(OLD.organization_id, 'member.removed', OLD.user_id,
      jsonb_build_object('role', OLD.role, 'email', private.email_of(OLD.user_id)));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER memberships_audit AFTER INSERT OR UPDATE OR DELETE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.audit_memberships();
--> statement-breakpoint

CREATE FUNCTION private.audit_invitations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.audit(NEW.organization_id, 'invitation.created', NULL,
      jsonb_build_object('email', NEW.email, 'role', NEW.role));
  ELSIF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    PERFORM private.audit(NEW.organization_id, 'invitation.revoked', NULL,
      jsonb_build_object('email', NEW.email, 'role', NEW.role));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invitations_audit AFTER INSERT OR UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION private.audit_invitations();
--> statement-breakpoint

CREATE FUNCTION private.audit_sections() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  row_ public.section_assignments := coalesce(NEW, OLD);
  member uuid;
BEGIN
  SELECT m.user_id INTO member FROM public.memberships m WHERE m.id = row_.membership_id;
  -- A member being removed takes their assignments along; the removal itself is logged.
  IF member IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM private.audit(row_.organization_id,
    CASE TG_OP WHEN 'INSERT' THEN 'section.assigned' ELSE 'section.unassigned' END,
    member, jsonb_build_object('section', row_.section, 'email', private.email_of(member)));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER section_assignments_audit AFTER INSERT OR DELETE ON public.section_assignments
  FOR EACH ROW EXECUTE FUNCTION private.audit_sections();
--> statement-breakpoint

-- Grants are logged on both sides: the company that shares and the one that receives.
CREATE FUNCTION private.audit_grants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.access_grants := coalesce(NEW, OLD);
  act text;
  info jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    act := 'grant.created';
  ELSIF TG_OP = 'DELETE' THEN
    act := 'grant.deleted';
  ELSIF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    act := 'grant.revoked';
  ELSIF NEW.scope IS DISTINCT FROM OLD.scope OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    act := 'grant.changed';
  ELSE
    RETURN NULL;
  END IF;
  info := jsonb_build_object(
    'scope', g.scope, 'expires_at', g.expires_at,
    'grantor', (SELECT o.legal_name FROM public.organizations o WHERE o.id = g.grantor_org_id),
    'grantee', (SELECT o.legal_name FROM public.organizations o WHERE o.id = g.grantee_org_id));
  PERFORM private.audit(g.grantor_org_id, act, NULL, info);
  PERFORM private.audit(g.grantee_org_id, act, NULL, info);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER access_grants_audit AFTER INSERT OR UPDATE OR DELETE ON public.access_grants
  FOR EACH ROW EXECUTE FUNCTION private.audit_grants();
--> statement-breakpoint

REVOKE ALL ON FUNCTION private.audit_memberships() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.audit_invitations() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.audit_sections() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.audit_grants() FROM PUBLIC;
