-- Row-level security for sites and vehicles (step 1.1).
-- Members and organisations holding a grant from the company can read them; only owners and
-- admins change them (same rule as the company profile, docs/plan/10-roles-permissions.md).

CREATE POLICY sites_select ON public.sites FOR SELECT TO authenticated
  USING (private.has_role(organization_id) OR private.has_grant_from(organization_id));
--> statement-breakpoint
CREATE POLICY sites_insert ON public.sites FOR INSERT TO authenticated
  WITH CHECK (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
CREATE POLICY sites_update ON public.sites FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'))
  WITH CHECK (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
CREATE POLICY sites_delete ON public.sites FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

-- A vehicle may only point at a site of its own organisation.
CREATE FUNCTION private.site_in_org(site uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT site IS NULL OR EXISTS (
    SELECT 1 FROM public.sites s WHERE s.id = site AND s.organization_id = org
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.site_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.site_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

CREATE POLICY vehicles_select ON public.vehicles FOR SELECT TO authenticated
  USING (private.has_role(organization_id) OR private.has_grant_from(organization_id));
--> statement-breakpoint
CREATE POLICY vehicles_insert ON public.vehicles FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND private.site_in_org(site_id, organization_id)
  );
--> statement-breakpoint
CREATE POLICY vehicles_update ON public.vehicles FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'))
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND private.site_in_org(site_id, organization_id)
  );
--> statement-breakpoint
CREATE POLICY vehicles_delete ON public.vehicles FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sites, public.vehicles TO authenticated;
--> statement-breakpoint

CREATE TRIGGER sites_updated_at BEFORE UPDATE ON public.sites
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER vehicles_updated_at BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
