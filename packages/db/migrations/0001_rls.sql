-- Row-level security for tenancy and identity.
-- Rule: org A can never read or write org B's data unless an active access_grant covers it.
-- Helper functions live in the "private" schema, which the Supabase API does not expose.

CREATE SCHEMA IF NOT EXISTS private;
--> statement-breakpoint
GRANT USAGE ON SCHEMA private TO authenticated;
--> statement-breakpoint

-- Is the current user an active member of this organisation (optionally with one of these roles)?
CREATE FUNCTION private.has_role(org uuid, roles public.membership_role[] DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND (roles IS NULL OR m.role = ANY (roles))
  );
$$;
--> statement-breakpoint

-- Does the current user belong to an organisation that holds an active grant from this one?
CREATE FUNCTION private.has_grant_from(org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.access_grants g
    JOIN public.memberships m ON m.organization_id = g.grantee_org_id
    WHERE g.grantor_org_id = org
      AND g.revoked_at IS NULL
      AND (g.expires_at IS NULL OR g.expires_at > now())
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
  );
$$;
--> statement-breakpoint

-- Has this organisation been granted access by an organisation the current user belongs to?
CREATE FUNCTION private.has_grant_to(org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.access_grants g
    JOIN public.memberships m ON m.organization_id = g.grantor_org_id
    WHERE g.grantee_org_id = org
      AND g.revoked_at IS NULL
      AND (g.expires_at IS NULL OR g.expires_at > now())
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
  );
$$;
--> statement-breakpoint

-- Does the current user share an active organisation with this user?
CREATE FUNCTION private.shares_org_with(other_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships me
    JOIN public.memberships them ON them.organization_id = me.organization_id
    WHERE me.user_id = (SELECT auth.uid()) AND me.status = 'active'
      AND them.user_id = other_user
  );
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION private.has_role(uuid, public.membership_role[]) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.has_grant_from(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.has_grant_to(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.shares_org_with(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.membership_role[]) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.has_grant_from(uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.has_grant_to(uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.shares_org_with(uuid) TO authenticated;
--> statement-breakpoint

-- ── organizations ────────────────────────────────────────────────────────────
-- No INSERT or DELETE policy: organisations are created only through
-- public.create_organization(), which also makes the caller the owner.
CREATE POLICY organizations_select ON public.organizations FOR SELECT TO authenticated
  USING (private.has_role(id) OR private.has_grant_from(id) OR private.has_grant_to(id));
--> statement-breakpoint
CREATE POLICY organizations_update ON public.organizations FOR UPDATE TO authenticated
  USING (private.has_role(id, '{owner,admin}'))
  WITH CHECK (private.has_role(id, '{owner,admin}'));
--> statement-breakpoint

-- ── profiles ─────────────────────────────────────────────────────────────────
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR private.shares_org_with(id));
--> statement-breakpoint
CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));
--> statement-breakpoint
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));
--> statement-breakpoint

-- ── memberships ──────────────────────────────────────────────────────────────
-- Members see their organisation's member list; anyone sees their own memberships.
-- Owners and admins manage members, but only owners can grant, change or remove the owner role.
CREATE POLICY memberships_select ON public.memberships FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY memberships_insert ON public.memberships FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND (role <> 'owner' OR private.has_role(organization_id, '{owner}'))
  );
--> statement-breakpoint
CREATE POLICY memberships_update ON public.memberships FOR UPDATE TO authenticated
  USING (
    private.has_role(organization_id, '{owner,admin}')
    AND (role <> 'owner' OR private.has_role(organization_id, '{owner}'))
  )
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND (role <> 'owner' OR private.has_role(organization_id, '{owner}'))
  );
--> statement-breakpoint
CREATE POLICY memberships_delete ON public.memberships FOR DELETE TO authenticated
  USING (
    private.has_role(organization_id, '{owner,admin}')
    AND (role <> 'owner' OR private.has_role(organization_id, '{owner}'))
  );
--> statement-breakpoint

-- An organisation must always keep at least one active owner.
CREATE FUNCTION private.keep_one_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Skip when the organisation itself is being deleted (cascade).
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = OLD.organization_id) THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = OLD.organization_id AND m.role = 'owner' AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'organization % must keep at least one active owner', OLD.organization_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER memberships_keep_one_owner
  AFTER UPDATE OR DELETE ON public.memberships
  FOR EACH ROW WHEN (OLD.role = 'owner' AND OLD.status = 'active')
  EXECUTE FUNCTION private.keep_one_owner();
--> statement-breakpoint

-- ── access_grants ────────────────────────────────────────────────────────────
-- Both sides can see a grant. Only the grantor's owners and admins create or revoke it.
-- No DELETE policy: grants are revoked (revoked_at), never deleted, so the history stays.
CREATE POLICY access_grants_select ON public.access_grants FOR SELECT TO authenticated
  USING (private.has_role(grantor_org_id) OR private.has_role(grantee_org_id));
--> statement-breakpoint
CREATE POLICY access_grants_insert ON public.access_grants FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(grantor_org_id, '{owner,admin}')
    AND granted_by = (SELECT auth.uid())
    AND revoked_at IS NULL
  );
--> statement-breakpoint
CREATE POLICY access_grants_update ON public.access_grants FOR UPDATE TO authenticated
  USING (private.has_role(grantor_org_id, '{owner,admin}'))
  WITH CHECK (private.has_role(grantor_org_id, '{owner,admin}'));
--> statement-breakpoint

-- ── updated_at ───────────────────────────────────────────────────────────────
CREATE FUNCTION private.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organizations_updated_at BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER memberships_updated_at BEFORE UPDATE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER access_grants_updated_at BEFORE UPDATE ON public.access_grants
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- ── create_organization (API) ────────────────────────────────────────────────
-- Creates an organisation and makes the calling user its owner, in one step.
CREATE FUNCTION public.create_organization(
  legal_name text,
  org_type public.organization_type DEFAULT 'sme',
  default_locale public.locale DEFAULT 'bg'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  new_id uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF org_type = 'platform' THEN
    RAISE EXCEPTION 'platform organisations cannot be self-created' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.organizations (legal_name, type, default_locale)
    VALUES (create_organization.legal_name, org_type, create_organization.default_locale)
    RETURNING id INTO new_id;
  INSERT INTO public.memberships (organization_id, user_id, role, status)
    VALUES (new_id, uid, 'owner', 'active');
  RETURN new_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.create_organization(text, public.organization_type, public.locale) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.create_organization(text, public.organization_type, public.locale) TO authenticated;
