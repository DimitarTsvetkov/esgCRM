-- Step 2.10: platform staff (docs/plan/10 §2).
-- * Staff roles live in platform_staff, apart from tenant memberships. A staff role alone
--   never reads a customer's data.
-- * Support access: a staff member asks with a reason, the customer's owner or admin allows it for
--   15, 30 or 60 minutes. While it lasts, the staff member reads the company like a viewer
--   (private.has_role with no roles); every change stays impossible.
-- * Break-glass: a platform owner or admin asks with a reason, a second one approves, access
--   lasts 24 hours and the company's owners are notified.
-- * Suspension: a suspended company is read-only for its members (has_role with roles is false).
-- * Everything staff do is written to staff_audit_log; access events also to the company's log.

-- ── Helpers ──────────────────────────────────────────────────────────────────
CREATE FUNCTION private.is_staff(roles public.platform_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_staff s
    WHERE s.user_id = (SELECT auth.uid()) AND s.role = ANY (roles));
$$;
--> statement-breakpoint
-- Open support or break-glass access of the current user to `org`.
CREATE FUNCTION private.support_active(org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.support_access a
    JOIN public.platform_staff s ON s.user_id = a.staff_user_id
    WHERE a.organization_id = org AND a.staff_user_id = (SELECT auth.uid())
      AND a.status = 'active' AND a.expires_at > now()
      AND s.role IN ('platform_owner', 'platform_admin', 'support_agent'));
$$;
--> statement-breakpoint
-- Owner or admin of `org`, also while it is suspended (they still decide about support access).
CREATE FUNCTION private.is_org_admin(org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.memberships m
    WHERE m.organization_id = org AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active' AND m.role IN ('owner', 'admin'));
$$;
--> statement-breakpoint
CREATE FUNCTION private.staff_log(what text, org uuid, details jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.staff_audit_log (actor_id, action, organization_id, details)
    VALUES ((SELECT auth.uid()), what, org, coalesce(details, '{}'::jsonb));
$$;
--> statement-breakpoint
CREATE FUNCTION private.person_name(person uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(nullif(p.full_name, ''), u.email::text)
  FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = person;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_staff(public.platform_role[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_staff(public.platform_role[]) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.support_active(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.support_active(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_org_admin(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_org_admin(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.staff_log(text, uuid, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.person_name(uuid) FROM PUBLIC;
--> statement-breakpoint

-- ── Who belongs to an organisation ───────────────────────────────────────────
-- Members read their organisation; with roles, they must also not be suspended (read-only).
-- Staff with open support or break-glass access read it like a viewer, never more.
CREATE OR REPLACE FUNCTION private.has_role(org uuid, roles public.membership_role[] DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.organization_id = org
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND (
          roles IS NULL
          OR m.role = ANY (roles)
          -- Operators may do everything contributors may (and more, through their own rules).
          OR (m.role::text = 'operator' AND 'contributor' = ANY (roles::text[]))
          -- Approvers may do everything operators may.
          OR (m.role::text = 'approver' AND ('contributor' = ANY (roles::text[]) OR 'operator' = ANY (roles::text[])))
        )
    )
    AND (roles IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.organizations o WHERE o.id = org AND o.suspended_at IS NOT NULL))
  ) OR (roles IS NULL AND private.support_active(org));
$$;
--> statement-breakpoint
-- Opening a request changes it, so staff reading the company can't.
CREATE OR REPLACE FUNCTION public.respond_to_data_request(
  request uuid,
  action text,
  report uuid DEFAULT NULL,
  submission jsonb DEFAULT NULL,
  note text DEFAULT NULL
) RETURNS public.data_request_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.data_requests := private.load_request(request);
  next_status public.data_request_status;
BEGIN
  IF r.recipient_org_id IS NULL OR NOT private.has_role(r.recipient_org_id,
      '{owner,admin,approver,operator,contributor,viewer}') THEN
    RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  -- Sharing data with another organisation, or saying no, is for owners and admins.
  IF action IN ('submit', 'decline') AND NOT private.has_role(r.recipient_org_id, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF action = 'open' THEN
    IF r.status <> 'sent' THEN
      RETURN r.status;  -- opening again changes nothing
    END IF;
    UPDATE public.data_requests SET status = 'opened', opened_at = now(), updated_at = now()
      WHERE id = r.id;
    RETURN 'opened';
  ELSIF action = 'start' THEN
    IF r.status NOT IN ('sent', 'opened') THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = 'check_violation';
    END IF;
    next_status := 'in_progress';
    UPDATE public.data_requests SET status = next_status,
      opened_at = coalesce(r.opened_at, now()), updated_at = now() WHERE id = r.id;
  ELSIF action = 'decline' THEN
    IF r.status NOT IN ('sent', 'opened', 'in_progress') THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = 'check_violation';
    END IF;
    IF note IS NULL OR length(trim(note)) < 3 THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = 'check_violation';
    END IF;
    next_status := 'declined';
    UPDATE public.data_requests SET status = next_status, response_note = left(trim(note), 1000),
      decided_at = now(), updated_at = now() WHERE id = r.id;
  ELSIF action = 'submit' THEN
    IF r.status NOT IN ('sent', 'opened', 'in_progress', 'rejected') THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = 'check_violation';
    END IF;
    -- Only a valid (issued, not expired) ESG Passport of this company can be shared.
    IF NOT EXISTS (
      SELECT 1 FROM public.reports p
      WHERE p.id = report AND p.organization_id = r.recipient_org_id
        AND p.kind = 'esg_passport' AND p.status = 'issued' AND p.valid_until >= current_date
    ) THEN
      RAISE EXCEPTION 'report_not_shareable' USING ERRCODE = 'check_violation';
    END IF;
    next_status := 'submitted';
    UPDATE public.data_requests SET status = next_status, shared_report_id = report,
      submission = coalesce(respond_to_data_request.submission, '{}'::jsonb),
      submitted_at = now(), response_note = NULL, decided_at = NULL, decided_by = NULL,
      updated_at = now() WHERE id = r.id;
    -- The requester's CRM now knows which organisation this company is.
    UPDATE public.crm_accounts SET linked_org_id = r.recipient_org_id
      WHERE id = r.recipient_account_id AND linked_org_id IS NULL;
  ELSE
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = 'check_violation';
  END IF;
  RETURN next_status;
END;
$$;
--> statement-breakpoint

-- ── Tables: read rules (all writes go through the functions below) ───────────
CREATE POLICY platform_staff_select ON public.platform_staff FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.is_staff('{platform_owner,platform_admin}'));
--> statement-breakpoint
CREATE POLICY staff_audit_log_select ON public.staff_audit_log FOR SELECT TO authenticated
  USING (private.is_staff('{platform_owner,platform_admin}'));
--> statement-breakpoint
CREATE POLICY staff_notes_select ON public.staff_notes FOR SELECT TO authenticated
  USING (private.is_staff('{platform_owner,platform_admin,support_agent,support_readonly}'));
--> statement-breakpoint
CREATE POLICY support_access_select ON public.support_access FOR SELECT TO authenticated
  USING (staff_user_id = (SELECT auth.uid()) OR private.is_org_admin(organization_id)
    OR private.is_staff('{platform_owner,platform_admin}'));
--> statement-breakpoint
REVOKE ALL ON public.platform_staff, public.staff_audit_log, public.staff_notes, public.support_access
  FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.platform_staff, public.staff_audit_log, public.staff_notes, public.support_access
  TO authenticated;
--> statement-breakpoint
CREATE FUNCTION private.staff_audit_log_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER staff_audit_log_guard BEFORE UPDATE OR DELETE ON public.staff_audit_log
  FOR EACH ROW EXECUTE FUNCTION private.staff_audit_log_guard();
--> statement-breakpoint

-- ── Staff console: read ──────────────────────────────────────────────────────
CREATE FUNCTION public.staff_list_organizations(search text DEFAULT NULL)
RETURNS TABLE (id uuid, legal_name text, eik text, type text, created_at timestamptz,
  suspended_at timestamptz, members bigint, plan text, status text, last_import_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  q text := nullif(btrim(coalesce(search, '')), '');
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent,support_readonly}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN QUERY
    SELECT o.id, o.legal_name, o.eik, o.type::text, o.created_at, o.suspended_at,
      (SELECT count(*) FROM public.memberships m WHERE m.organization_id = o.id AND m.status = 'active'),
      s.plan::text, s.status::text,
      (SELECT max(i.created_at) FROM public.imports i WHERE i.organization_id = o.id)
    FROM public.organizations o
    LEFT JOIN public.subscriptions s ON s.organization_id = o.id
    WHERE q IS NULL OR o.legal_name ILIKE '%' || q || '%' OR o.eik = q
    ORDER BY o.created_at DESC
    LIMIT 200;
END;
$$;
--> statement-breakpoint
-- Account facts for support: people, plan, invitations, import status, notes, access history.
-- No ESG data. Every look is logged.
CREATE FUNCTION public.staff_org_overview(org uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent,support_readonly}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT jsonb_build_object(
    'org', jsonb_build_object('id', o.id, 'legalName', o.legal_name, 'eik', o.eik, 'type', o.type,
      'createdAt', o.created_at, 'suspendedAt', o.suspended_at, 'suspendedReason', o.suspended_reason,
      'requireApproval', o.require_approval),
    'subscription', (SELECT jsonb_build_object('plan', s.plan, 'status', s.status,
      'trialEndsAt', s.trial_ends_at, 'currentPeriodEnd', s.current_period_end)
      FROM public.subscriptions s WHERE s.organization_id = o.id),
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('userId', m.user_id,
      'name', p.full_name, 'email', u.email, 'role', m.role, 'status', m.status,
      'since', m.created_at) ORDER BY m.created_at)
      FROM public.memberships m JOIN auth.users u ON u.id = m.user_id
      LEFT JOIN public.profiles p ON p.id = m.user_id WHERE m.organization_id = o.id), '[]'::jsonb),
    'invitations', coalesce((SELECT jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role,
      'expiresAt', i.expires_at) ORDER BY i.created_at DESC)
      FROM public.invitations i WHERE i.organization_id = o.id AND i.accepted_at IS NULL
        AND i.revoked_at IS NULL AND i.expires_at > now()), '[]'::jsonb),
    'imports', coalesce((SELECT jsonb_agg(x ORDER BY x->>'createdAt' DESC) FROM (
      SELECT jsonb_build_object('fileName', i.file_name, 'status', i.status, 'rowsTotal', i.rows_total,
        'rowsImported', i.rows_imported, 'rowsError', i.rows_error, 'createdAt', i.created_at) AS x
      FROM public.imports i WHERE i.organization_id = o.id ORDER BY i.created_at DESC LIMIT 10) t), '[]'::jsonb),
    'notes', coalesce((SELECT jsonb_agg(jsonb_build_object('body', n.body,
      'author', private.person_name(n.author_id), 'createdAt', n.created_at) ORDER BY n.created_at DESC)
      FROM public.staff_notes n WHERE n.organization_id = o.id), '[]'::jsonb),
    'access', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind,
      'status', CASE WHEN a.status = 'active' AND a.expires_at <= now() THEN 'ended' ELSE a.status::text END,
      'reason', a.reason, 'staff', private.person_name(a.staff_user_id),
      'staffUserId', a.staff_user_id, 'requestedAt', a.requested_at,
      'decidedBy', private.person_name(a.decided_by), 'expiresAt', a.expires_at,
      'endedAt', coalesce(a.ended_at, CASE WHEN a.status = 'active' AND a.expires_at <= now() THEN a.expires_at END))
      ORDER BY a.requested_at DESC)
      FROM public.support_access a WHERE a.organization_id = o.id), '[]'::jsonb)
  ) INTO result
  FROM public.organizations o WHERE o.id = org;
  IF result IS NULL THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  PERFORM private.staff_log('org.viewed', org);
  RETURN result;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.staff_members()
RETURNS TABLE (user_id uuid, email text, name text, role public.platform_role, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN QUERY
    SELECT s.user_id, u.email::text, p.full_name, s.role, s.granted_at
    FROM public.platform_staff s JOIN auth.users u ON u.id = s.user_id
    LEFT JOIN public.profiles p ON p.id = s.user_id
    ORDER BY s.role, u.email;
END;
$$;
--> statement-breakpoint

-- ── Staff console: changes ───────────────────────────────────────────────────
CREATE FUNCTION public.staff_add_note(org uuid, body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_id uuid;
  clean text := btrim(coalesce(body, ''));
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF length(clean) < 1 OR length(clean) > 4000 THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  INSERT INTO public.staff_notes (organization_id, author_id, body)
    VALUES (org, (SELECT auth.uid()), clean) RETURNING id INTO new_id;
  PERFORM private.staff_log('note.added', org);
  RETURN new_id;
END;
$$;
--> statement-breakpoint
-- Suspending makes the company read-only for its members; its data stays.
CREATE FUNCTION public.staff_set_suspension(org uuid, suspend boolean, reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean text := nullif(btrim(coalesce(reason, '')), '');
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF suspend AND (clean IS NULL OR length(clean) < 10 OR length(clean) > 1000) THEN
    RAISE EXCEPTION 'reason_required';
  END IF;
  UPDATE public.organizations
    SET suspended_at = CASE WHEN suspend THEN coalesce(suspended_at, now()) END,
        suspended_reason = CASE WHEN suspend THEN clean END
    WHERE id = org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  PERFORM private.staff_log(CASE WHEN suspend THEN 'org.suspended' ELSE 'org.restored' END, org,
    jsonb_build_object('reason', clean));
  PERFORM private.audit(org, CASE WHEN suspend THEN 'org.suspended' ELSE 'org.restored' END, NULL,
    jsonb_build_object('reason', clean));
END;
$$;
--> statement-breakpoint
-- A support agent asks the customer for read access. The owners and admins are notified.
CREATE FUNCTION public.staff_request_access(org uuid, reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_id uuid;
  clean text := btrim(coalesce(reason, ''));
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF length(clean) < 10 OR length(clean) > 1000 THEN
    RAISE EXCEPTION 'reason_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = org) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  SELECT a.id INTO new_id FROM public.support_access a
    WHERE a.organization_id = org AND a.staff_user_id = (SELECT auth.uid()) AND a.kind = 'consent'
      AND (a.status = 'requested' OR (a.status = 'active' AND a.expires_at > now()));
  IF new_id IS NOT NULL THEN
    RAISE EXCEPTION 'access_open';
  END IF;
  INSERT INTO public.support_access (organization_id, staff_user_id, kind, reason)
    VALUES (org, (SELECT auth.uid()), 'consent', clean) RETURNING id INTO new_id;
  PERFORM private.staff_log('access.requested', org, jsonb_build_object('accessId', new_id));
  PERFORM private.audit(org, 'support.requested', (SELECT auth.uid()), jsonb_build_object('reason', clean));
  PERFORM private.notify_roles(org, '{owner,admin}', 'support_access_requested',
    jsonb_build_object('accessId', new_id, 'staff', private.person_name((SELECT auth.uid())), 'reason', clean),
    'support_access_requested:' || new_id);
  RETURN new_id;
END;
$$;
--> statement-breakpoint
-- The customer's owner or admin allows (15, 30 or 60 minutes) or declines.
CREATE FUNCTION public.decide_support_access(access uuid, approve boolean, minutes integer DEFAULT 30)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a public.support_access;
BEGIN
  SELECT * INTO a FROM public.support_access WHERE id = access FOR UPDATE;
  IF a.id IS NULL OR NOT private.is_org_admin(a.organization_id) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF a.kind <> 'consent' OR a.status <> 'requested' THEN
    RAISE EXCEPTION 'access_closed';
  END IF;
  IF approve AND minutes NOT IN (15, 30, 60) THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  UPDATE public.support_access SET
    status = CASE WHEN approve THEN 'active' ELSE 'declined' END::public.support_access_status,
    decided_by = (SELECT auth.uid()), decided_at = now(),
    minutes = CASE WHEN approve THEN decide_support_access.minutes END,
    expires_at = CASE WHEN approve THEN now() + make_interval(mins => decide_support_access.minutes) END
    WHERE id = access;
  PERFORM private.audit(a.organization_id, CASE WHEN approve THEN 'support.granted' ELSE 'support.declined' END,
    a.staff_user_id, jsonb_build_object('minutes', CASE WHEN approve THEN minutes END));
  PERFORM private.staff_log(CASE WHEN approve THEN 'access.granted' ELSE 'access.declined' END,
    a.organization_id, jsonb_build_object('accessId', a.id, 'minutes', CASE WHEN approve THEN minutes END));
END;
$$;
--> statement-breakpoint
-- Ends open access early: the customer's owner or admin, the staff member, or a platform owner/admin.
CREATE FUNCTION public.end_support_access(access uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a public.support_access;
BEGIN
  SELECT * INTO a FROM public.support_access WHERE id = access FOR UPDATE;
  IF a.id IS NULL OR NOT (private.is_org_admin(a.organization_id)
      OR a.staff_user_id = (SELECT auth.uid()) OR private.is_staff('{platform_owner,platform_admin}')) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF a.status NOT IN ('requested', 'active') OR (a.status = 'active' AND a.expires_at <= now()) THEN
    RAISE EXCEPTION 'access_closed';
  END IF;
  UPDATE public.support_access SET status = 'ended', ended_at = now(), ended_by = (SELECT auth.uid())
    WHERE id = access;
  PERFORM private.audit(a.organization_id, 'support.ended', a.staff_user_id, '{}'::jsonb);
  PERFORM private.staff_log('access.ended', a.organization_id, jsonb_build_object('accessId', a.id));
END;
$$;
--> statement-breakpoint
-- Break-glass: reading a company without its consent, for an emergency. A second platform owner or
-- admin must approve; it lasts 24 hours and the company's owners are told.
CREATE FUNCTION public.staff_request_break_glass(org uuid, reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_id uuid;
  clean text := btrim(coalesce(reason, ''));
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF length(clean) < 10 OR length(clean) > 1000 THEN
    RAISE EXCEPTION 'reason_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = org) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  INSERT INTO public.support_access (organization_id, staff_user_id, kind, reason)
    VALUES (org, (SELECT auth.uid()), 'break_glass', clean) RETURNING id INTO new_id;
  PERFORM private.staff_log('break_glass.requested', org, jsonb_build_object('accessId', new_id, 'reason', clean));
  RETURN new_id;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.staff_approve_break_glass(access uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a public.support_access;
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT * INTO a FROM public.support_access WHERE id = access FOR UPDATE;
  IF a.id IS NULL OR a.kind <> 'break_glass' OR a.status <> 'requested' THEN
    RAISE EXCEPTION 'access_closed';
  END IF;
  IF a.staff_user_id = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'approval_own_request';
  END IF;
  UPDATE public.support_access SET status = 'active', decided_by = (SELECT auth.uid()),
    decided_at = now(), minutes = 1440, expires_at = now() + interval '24 hours'
    WHERE id = access;
  PERFORM private.staff_log('break_glass.approved', a.organization_id, jsonb_build_object('accessId', a.id));
  PERFORM private.audit(a.organization_id, 'support.break_glass', a.staff_user_id,
    jsonb_build_object('reason', a.reason));
  PERFORM private.notify_roles(a.organization_id, '{owner}', 'break_glass_opened',
    jsonb_build_object('accessId', a.id, 'staff', private.person_name(a.staff_user_id), 'reason', a.reason),
    'break_glass_opened:' || a.id);
END;
$$;
--> statement-breakpoint
-- Platform owners give and take staff roles. There is always at least one platform owner.
CREATE FUNCTION public.staff_set_role(person_email text, new_role public.platform_role)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  person uuid;
  old_role public.platform_role;
BEGIN
  IF NOT private.is_staff('{platform_owner}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT u.id INTO person FROM auth.users u WHERE lower(u.email) = lower(btrim(person_email));
  IF person IS NULL THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;
  SELECT s.role INTO old_role FROM public.platform_staff s WHERE s.user_id = person FOR UPDATE;
  IF old_role = 'platform_owner' AND new_role <> 'platform_owner' AND
      (SELECT count(*) FROM public.platform_staff WHERE role = 'platform_owner') <= 1 THEN
    RAISE EXCEPTION 'last_platform_owner';
  END IF;
  INSERT INTO public.platform_staff (user_id, role, granted_by) VALUES (person, new_role, (SELECT auth.uid()))
    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, granted_by = EXCLUDED.granted_by,
      granted_at = now();
  PERFORM private.staff_log('staff.role_set', NULL,
    jsonb_build_object('userId', person, 'from', old_role, 'to', new_role));
  RETURN person;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.staff_remove(person uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  old_role public.platform_role;
BEGIN
  IF NOT private.is_staff('{platform_owner}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT s.role INTO old_role FROM public.platform_staff s WHERE s.user_id = person FOR UPDATE;
  IF old_role IS NULL THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  IF old_role = 'platform_owner' AND
      (SELECT count(*) FROM public.platform_staff WHERE role = 'platform_owner') <= 1 THEN
    RAISE EXCEPTION 'last_platform_owner';
  END IF;
  DELETE FROM public.platform_staff WHERE user_id = person;
  UPDATE public.support_access SET status = 'ended', ended_at = now(), ended_by = (SELECT auth.uid())
    WHERE staff_user_id = person AND status IN ('requested', 'active');
  PERFORM private.staff_log('staff.removed', NULL, jsonb_build_object('userId', person, 'from', old_role));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_list_organizations(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_list_organizations(text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_org_overview(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_org_overview(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_members() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_members() TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_add_note(uuid, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_add_note(uuid, text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_set_suspension(uuid, boolean, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_set_suspension(uuid, boolean, text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_request_access(uuid, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_request_access(uuid, text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.decide_support_access(uuid, boolean, integer) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.decide_support_access(uuid, boolean, integer) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.end_support_access(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.end_support_access(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_request_break_glass(uuid, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_request_break_glass(uuid, text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_approve_break_glass(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_approve_break_glass(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_set_role(text, public.platform_role) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_set_role(text, public.platform_role) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_remove(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_remove(uuid) TO authenticated;
