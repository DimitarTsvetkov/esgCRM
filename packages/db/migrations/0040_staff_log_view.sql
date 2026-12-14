-- Step 2.10: the staff log page shows names, not ids. Platform owners and admins only.
CREATE FUNCTION public.staff_log_entries(max_rows integer DEFAULT 200)
RETURNS TABLE (id uuid, created_at timestamptz, actor text, action text, organization_id uuid,
  organization text, details jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN QUERY
    SELECT l.id, l.created_at, private.person_name(l.actor_id), l.action, l.organization_id,
      o.legal_name, l.details || CASE WHEN l.details ? 'userId'
        THEN jsonb_build_object('person', private.person_name((l.details->>'userId')::uuid))
        ELSE '{}'::jsonb END
    FROM public.staff_audit_log l
    LEFT JOIN public.organizations o ON o.id = l.organization_id
    ORDER BY l.created_at DESC
    LIMIT least(greatest(coalesce(max_rows, 200), 1), 1000);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_log_entries(integer) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_log_entries(integer) TO authenticated;
