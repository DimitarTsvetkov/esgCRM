-- Data requests (step 2.4): who sees a request, the only ways its status may change, and what
-- the requester may see of the company's data once the company shares it.
--
-- Status flow (every other change is refused):
--   sent → opened → in_progress → submitted → accepted | rejected
--   sent | opened | in_progress → declined (the company says no) | withdrawn (the requester)
--   rejected → submitted (the company answers again)
-- "expired" is reserved for the reminder job (step 2.8); the app shows overdue requests as such.

-- ── Filled in on insert ──────────────────────────────────────────────────────
CREATE FUNCTION private.data_requests_prepare() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  account_eik text;
BEGIN
  NEW.requester_name := (SELECT o.legal_name FROM public.organizations o WHERE o.id = NEW.requester_org_id);
  -- 244 random bits from Postgres' secure generator (as for invitations).
  NEW.token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  NEW.status := 'sent';
  NEW.shared_report_id := NULL;
  NEW.submission := NULL;
  NEW.response_note := NULL;
  NEW.opened_at := NULL;
  NEW.submitted_at := NULL;
  NEW.decided_at := NULL;
  NEW.decided_by := NULL;
  -- Delivered straight to the company's inbox when exactly one SME on the platform has this ЕИК.
  SELECT a.eik INTO account_eik FROM public.crm_accounts a WHERE a.id = NEW.recipient_account_id;
  NEW.recipient_org_id := CASE WHEN account_eik IS NULL THEN NULL ELSE (
    SELECT CASE WHEN count(*) = 1 THEN min(o.id::text)::uuid END
    FROM public.organizations o WHERE o.type = 'sme' AND o.eik = account_eik
  ) END;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER data_requests_prepare BEFORE INSERT ON public.data_requests
  FOR EACH ROW EXECUTE FUNCTION private.data_requests_prepare();
--> statement-breakpoint

-- ── Who sees and creates requests ────────────────────────────────────────────
CREATE POLICY data_requests_select ON public.data_requests FOR SELECT TO authenticated
  USING (
    private.crm_access(requester_org_id)
    OR (recipient_org_id IS NOT NULL AND private.has_role(recipient_org_id))
  );
--> statement-breakpoint
CREATE POLICY data_requests_insert ON public.data_requests FOR INSERT TO authenticated
  WITH CHECK (
    private.crm_access(requester_org_id, '{owner,admin,contributor}')
    AND private.crm_account_in_org(recipient_account_id, requester_org_id)
    AND created_by = (SELECT auth.uid())
  );
--> statement-breakpoint
-- No UPDATE or DELETE policy: status changes go through the functions below.

-- ── The requester sees what was shared with it ───────────────────────────────
CREATE FUNCTION private.report_shared_with_me(report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.data_requests r
    WHERE r.shared_report_id = report
      AND r.status IN ('submitted', 'accepted')
      AND private.crm_access(r.requester_org_id)
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.report_shared_with_me(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.report_shared_with_me(uuid) TO authenticated;
--> statement-breakpoint
CREATE POLICY reports_select_shared ON public.reports FOR SELECT TO authenticated
  USING (private.report_shared_with_me(id));
--> statement-breakpoint

-- ── Status changes ───────────────────────────────────────────────────────────
CREATE FUNCTION private.load_request(request uuid) RETURNS public.data_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.data_requests;
BEGIN
  SELECT * INTO r FROM public.data_requests WHERE id = request FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN r;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.load_request(uuid) FROM PUBLIC;
--> statement-breakpoint

-- What a link shows before it is claimed: who asks, for what and by when. Signed-out visitors see
-- it too (the link is the secret), so the page can say who asks before they sign in.
CREATE FUNCTION public.get_data_request(token text)
RETURNS TABLE (requester_name text, template public.data_request_template, reporting_year smallint,
               due_date date, status public.data_request_status, claimed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.requester_name, r.template, r.reporting_year, r.due_date, r.status,
         r.recipient_org_id IS NOT NULL
  FROM public.data_requests r WHERE r.token = get_data_request.token AND length(token) = 64;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.get_data_request(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.get_data_request(text) TO anon, authenticated;
--> statement-breakpoint

-- The company adds a request to its inbox with the link. Only owners and admins of an SME; when
-- both sides have an ЕИК they must match; a request already in another company's inbox stays there.
CREATE FUNCTION public.claim_data_request(token text, org uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.data_requests;
  account_eik text;
  org_eik text;
BEGIN
  IF NOT private.has_role(org, '{owner,admin}')
     OR (SELECT o.type FROM public.organizations o WHERE o.id = org) IS DISTINCT FROM 'sme' THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO r FROM public.data_requests d
    WHERE d.token = claim_data_request.token AND length(claim_data_request.token) = 64 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  IF r.recipient_org_id = org THEN
    RETURN r.id;
  END IF;
  IF r.recipient_org_id IS NOT NULL THEN
    RAISE EXCEPTION 'request_claimed' USING ERRCODE = 'check_violation';
  END IF;
  IF r.status NOT IN ('sent', 'opened', 'in_progress') THEN
    RAISE EXCEPTION 'request_closed' USING ERRCODE = 'check_violation';
  END IF;
  SELECT a.eik INTO account_eik FROM public.crm_accounts a WHERE a.id = r.recipient_account_id;
  SELECT o.eik INTO org_eik FROM public.organizations o WHERE o.id = org;
  IF account_eik IS NOT NULL AND org_eik IS NOT NULL AND account_eik <> org_eik THEN
    RAISE EXCEPTION 'request_eik_mismatch' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.data_requests SET recipient_org_id = org, updated_at = now() WHERE id = r.id;
  RETURN r.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.claim_data_request(text, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.claim_data_request(text, uuid) TO authenticated;
--> statement-breakpoint

-- The company's side: open, start, decline, submit.
CREATE FUNCTION public.respond_to_data_request(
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
  IF r.recipient_org_id IS NULL OR NOT private.has_role(r.recipient_org_id) THEN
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
REVOKE ALL ON FUNCTION public.respond_to_data_request(uuid, text, uuid, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.respond_to_data_request(uuid, text, uuid, jsonb, text) TO authenticated;
--> statement-breakpoint

-- The requester's side: accept or reject an answer, or withdraw the request.
CREATE FUNCTION public.decide_data_request(request uuid, action text, note text DEFAULT NULL)
RETURNS public.data_request_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.data_requests := private.load_request(request);
  next_status public.data_request_status;
BEGIN
  IF NOT private.crm_access(r.requester_org_id) THEN
    RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT private.crm_access(r.requester_org_id, '{owner,admin,contributor}') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF action IN ('accept', 'reject') THEN
    IF r.status <> 'submitted' THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = 'check_violation';
    END IF;
    IF action = 'reject' AND (note IS NULL OR length(trim(note)) < 3) THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = 'check_violation';
    END IF;
    next_status := CASE WHEN action = 'accept' THEN 'accepted' ELSE 'rejected' END;
  ELSIF action = 'withdraw' THEN
    IF r.status NOT IN ('sent', 'opened', 'in_progress') THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = 'check_violation';
    END IF;
    next_status := 'withdrawn';
  ELSE
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.data_requests SET status = next_status,
    response_note = CASE WHEN note IS NULL OR trim(note) = '' THEN NULL ELSE left(trim(note), 1000) END,
    decided_at = now(), decided_by = (SELECT auth.uid()), updated_at = now()
    WHERE id = r.id;
  RETURN next_status;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.decide_data_request(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.decide_data_request(uuid, text, text) TO authenticated;
--> statement-breakpoint

-- ── On the requester's company timeline ──────────────────────────────────────
-- Changes made by the company itself are shown without a person's name (the requester cannot
-- see who works there).
CREATE FUNCTION private.data_requests_timeline() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  by_requester boolean := private.has_role(NEW.requester_org_id);
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.activities (owner_org_id, type, actor_user_id, actor_org_id, related_type,
                                 related_id, payload, occurred_at)
  VALUES (NEW.requester_org_id, 'request.' || NEW.status::text,
          CASE WHEN by_requester THEN (SELECT auth.uid()) END,
          CASE WHEN by_requester THEN NEW.requester_org_id ELSE NEW.recipient_org_id END,
          'crm_account', NEW.recipient_account_id,
          jsonb_build_object('requestId', NEW.id, 'template', NEW.template,
                             'year', NEW.reporting_year, 'byCompany', NOT by_requester),
          clock_timestamp());
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER data_requests_timeline AFTER INSERT OR UPDATE OF status ON public.data_requests
  FOR EACH ROW EXECUTE FUNCTION private.data_requests_timeline();
