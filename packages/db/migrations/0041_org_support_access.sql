-- Step 2.10: the company's owners and admins see who from our team asked for access, and why.
CREATE FUNCTION public.org_support_access(org uuid)
RETURNS TABLE (id uuid, kind public.support_access_kind, status text, reason text, staff text,
  requested_at timestamptz, decided_by text, expires_at timestamptz, ended_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_org_admin(org) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN QUERY
    SELECT a.id, a.kind,
      CASE WHEN a.status = 'active' AND a.expires_at <= now() THEN 'ended' ELSE a.status::text END,
      a.reason, private.person_name(a.staff_user_id), a.requested_at,
      private.person_name(a.decided_by), a.expires_at,
      coalesce(a.ended_at, CASE WHEN a.status = 'active' AND a.expires_at <= now() THEN a.expires_at END)
    FROM public.support_access a
    WHERE a.organization_id = org
    ORDER BY a.requested_at DESC
    LIMIT 20;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.org_support_access(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.org_support_access(uuid) TO authenticated;
