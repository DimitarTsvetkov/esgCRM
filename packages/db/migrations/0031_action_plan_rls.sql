-- Step 2.7: reduction targets and the action plan.
-- Targets are a company decision: owners and admins set them. Actions are everyday work:
-- owners, admins, operators and contributors with the "action_plan" section manage them.
-- Every member can read both.

-- ── Helpers ──────────────────────────────────────────────────────────────────
CREATE FUNCTION private.is_active_member(org uuid, member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org AND m.user_id = member AND m.status = 'active'
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_active_member(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_active_member(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- ── Targets ──────────────────────────────────────────────────────────────────
-- The base is copied from the company's own calculation for the base year, never typed in.
CREATE FUNCTION private.reduction_targets_prepare() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  run public.calculation_runs%ROWTYPE;
BEGIN
  SELECT * INTO run FROM public.calculation_runs r
    WHERE r.id = NEW.base_run_id AND r.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'base_run_required';
  END IF;
  IF extract(year FROM run.period_from)::int IS DISTINCT FROM NEW.base_year::int THEN
    RAISE EXCEPTION 'base_year_mismatch';
  END IF;
  NEW.base_kg := run.scope1_kg + run.scope2_location_kg
    + CASE WHEN NEW.scope = 's123' THEN run.scope3_kg ELSE 0 END;
  IF NEW.base_kg <= 0 THEN
    RAISE EXCEPTION 'base_empty';
  END IF;
  NEW.note := nullif(btrim(NEW.note), '');
  NEW.created_at := now();
  NEW.archived_at := NULL;
  NEW.archived_by := NULL;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reduction_targets_prepare BEFORE INSERT ON public.reduction_targets
  FOR EACH ROW EXECUTE FUNCTION private.reduction_targets_prepare();
--> statement-breakpoint
CREATE POLICY reduction_targets_select ON public.reduction_targets FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY reduction_targets_insert ON public.reduction_targets FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND created_by = (SELECT auth.uid())
  );
--> statement-breakpoint
GRANT SELECT, INSERT ON public.reduction_targets TO authenticated;
--> statement-breakpoint

-- Targets are never edited or deleted: archiving keeps the history of what was promised.
CREATE FUNCTION public.archive_reduction_target(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  org uuid;
BEGIN
  SELECT organization_id INTO org FROM public.reduction_targets WHERE id = target;
  IF org IS NULL OR auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  UPDATE public.reduction_targets SET archived_at = now(), archived_by = auth.uid()
    WHERE id = target AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'already_archived';
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.archive_reduction_target(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.archive_reduction_target(uuid) TO authenticated;
--> statement-breakpoint

-- ── Actions ──────────────────────────────────────────────────────────────────
CREATE FUNCTION private.plan_actions_prepare() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
       NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.library_key IS DISTINCT FROM OLD.library_key) THEN
    RAISE EXCEPTION 'action_immutable_fields';
  END IF;
  IF NEW.owner_user_id IS NOT NULL
     AND NOT private.is_active_member(NEW.organization_id, NEW.owner_user_id) THEN
    RAISE EXCEPTION 'owner_not_member';
  END IF;
  NEW.title := btrim(NEW.title);
  NEW.description := nullif(btrim(NEW.description), '');
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  END IF;
  NEW.updated_at := now();
  -- When an action is finished is recorded by the database, not typed in.
  IF NEW.status = 'done' THEN
    NEW.completed_at := CASE WHEN TG_OP = 'UPDATE' AND OLD.status = 'done'
                             THEN OLD.completed_at ELSE now() END;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER plan_actions_prepare BEFORE INSERT OR UPDATE ON public.plan_actions
  FOR EACH ROW EXECUTE FUNCTION private.plan_actions_prepare();
--> statement-breakpoint
CREATE POLICY plan_actions_select ON public.plan_actions FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY plan_actions_insert ON public.plan_actions FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{action_plan}')
    AND created_by = (SELECT auth.uid())
    AND updated_by = (SELECT auth.uid())
  );
--> statement-breakpoint
CREATE POLICY plan_actions_update ON public.plan_actions FOR UPDATE TO authenticated
  USING (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{action_plan}')
  )
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.section_allowed(organization_id, '{action_plan}')
    AND updated_by = (SELECT auth.uid())
  );
--> statement-breakpoint
CREATE POLICY plan_actions_delete ON public.plan_actions FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_actions TO authenticated;
