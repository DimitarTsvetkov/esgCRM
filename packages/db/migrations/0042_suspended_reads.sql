-- Step 2.10: a suspended company is read-only, not locked out. private.has_role with roles is
-- false while suspended (it guards changes), so the few read rules that name roles use
-- private.has_role_read instead: owners still see their invoices, change log, invitations and
-- share links while suspended (for example to pay and be restored).
CREATE FUNCTION private.has_role_read(org uuid, roles public.membership_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role = ANY (roles));
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.has_role_read(uuid, public.membership_role[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.has_role_read(uuid, public.membership_role[]) TO authenticated;
--> statement-breakpoint
ALTER POLICY invitations_select ON public.invitations
  USING (private.has_role_read(organization_id, '{owner,admin}'));
--> statement-breakpoint
ALTER POLICY report_views_select ON public.report_views
  USING (EXISTS (SELECT 1 FROM public.reports r
    WHERE r.id = report_id AND private.has_role_read(r.organization_id, '{owner,admin}')));
--> statement-breakpoint
ALTER POLICY invoices_select ON public.invoices
  USING (organization_id IS NOT NULL AND private.has_role_read(organization_id, '{owner}'));
--> statement-breakpoint
ALTER POLICY audit_log_select ON public.audit_log
  USING (private.has_role_read(organization_id, '{owner,admin}'));
--> statement-breakpoint
ALTER POLICY share_links_select ON public.share_links
  USING (private.has_role_read(organization_id, '{owner,admin}'));
--> statement-breakpoint
ALTER POLICY share_link_views_select ON public.share_link_views
  USING (EXISTS (SELECT 1 FROM public.share_links l
    WHERE l.id = link_id AND private.has_role_read(l.organization_id, '{owner,admin}')));
