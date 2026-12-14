-- Step 2.9: the approver role and report approval.
-- * approver: everything an operator may do, plus approving and issuing reports (docs/plan/10).
-- * A company can switch on "approval required" (organizations.require_approval, owner/admin).
--   Then a report is issued only if its exact content (the snapshot without its "issue" block)
--   was approved by a second person: owner, admin or approver, never the one who asked.

-- Approvers count as operators and contributors wherever a policy names those roles.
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
        -- Approvers may do everything operators may.
        OR (m.role::text = 'approver' AND ('contributor' = ANY (roles::text[]) OR 'operator' = ANY (roles::text[])))
      )
  );
$$;
--> statement-breakpoint

-- ── Approval requests ────────────────────────────────────────────────────────
CREATE POLICY report_approvals_select ON public.report_approvals FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
REVOKE ALL ON public.report_approvals FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.report_approvals TO authenticated;
--> statement-breakpoint

-- Asks for approval of a report's content. An older pending request for the same report is
-- withdrawn. Owners, admins, approvers and operators may ask.
CREATE FUNCTION public.request_report_approval(org uuid, report_kind public.report_kind,
  p_from date, content jsonb, note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_id uuid;
  clean_note text := nullif(btrim(coalesce(note, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin,approver,operator}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF report_kind NOT IN ('esg_passport', 'vsme_basic') OR content->>'kind' IS DISTINCT FROM report_kind::text
     OR content ? 'issue' OR content->'period'->>'from' IS DISTINCT FROM p_from::text THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  IF length(clean_note) > 1000 THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  UPDATE public.report_approvals SET status = 'withdrawn'
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from AND status IN ('pending', 'approved');
  INSERT INTO public.report_approvals (organization_id, kind, period_from, content, note, requested_by)
    VALUES (org, report_kind, p_from, content, clean_note, auth.uid())
    RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.request_report_approval(uuid, public.report_kind, date, jsonb, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.request_report_approval(uuid, public.report_kind, date, jsonb, text) TO authenticated;
--> statement-breakpoint

-- Approves or sends back a pending request. Never by the person who asked; sending back needs a reason.
CREATE FUNCTION public.decide_report_approval(approval uuid, approve boolean, note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a public.report_approvals;
  clean_note text := nullif(btrim(coalesce(note, '')), '');
BEGIN
  SELECT * INTO a FROM public.report_approvals WHERE id = approval FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT private.has_role(a.organization_id, '{owner,admin,approver}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF a.requested_by = auth.uid() THEN
    RAISE EXCEPTION 'approval_own_request';
  END IF;
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'approval_closed';
  END IF;
  IF NOT approve AND clean_note IS NULL THEN
    RAISE EXCEPTION 'reason_required';
  END IF;
  IF length(clean_note) > 1000 THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  UPDATE public.report_approvals
    SET status = CASE WHEN approve THEN 'approved' ELSE 'rejected' END::public.approval_status,
        decided_by = auth.uid(), decided_at = now(), decision_note = clean_note
    WHERE id = approval;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.decide_report_approval(uuid, boolean, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.decide_report_approval(uuid, boolean, text) TO authenticated;
--> statement-breakpoint

-- The person who asked can withdraw a request that is not used yet.
CREATE FUNCTION public.withdraw_report_approval(approval uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.report_approvals SET status = 'withdrawn'
    WHERE id = approval AND status IN ('pending', 'approved')
      AND (requested_by = auth.uid() OR private.has_role(organization_id, '{owner,admin}'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.withdraw_report_approval(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.withdraw_report_approval(uuid) TO authenticated;
--> statement-breakpoint

-- ── Notifications ────────────────────────────────────────────────────────────
CREATE FUNCTION private.report_approvals_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  facts jsonb := jsonb_build_object('approvalId', NEW.id, 'kind', NEW.kind,
    'year', extract(year FROM NEW.period_from)::int);
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.notify_roles(NEW.organization_id, '{owner,admin,approver}', 'approval_requested',
      facts || jsonb_build_object('note', NEW.note), 'approval_requested:' || NEW.id, NEW.requested_by);
  ELSIF NEW.status IN ('approved', 'rejected') AND OLD.status = 'pending' THEN
    PERFORM private.notify(NEW.organization_id, NEW.requested_by, 'approval_decided',
      facts || jsonb_build_object('approved', NEW.status = 'approved', 'note', NEW.decision_note),
      'approval_decided:' || NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER report_approvals_notify AFTER INSERT OR UPDATE ON public.report_approvals
  FOR EACH ROW EXECUTE FUNCTION private.report_approvals_notify();
--> statement-breakpoint

-- ── Issuing ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.issue_report(report jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  org uuid := (report->>'organization_id')::uuid;
  report_kind public.report_kind := (report->>'kind')::public.report_kind;
  p_from date := (report->>'period_from')::date;
  next_version integer;
  new_id uuid;
  run_row public.calculation_runs%ROWTYPE;
  org_row public.organizations%ROWTYPE;
  snap jsonb := report->'snapshot';
  approval_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin,approver}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  -- The issue date is part of the hashed snapshot, so it comes from the caller; it must be now.
  IF abs(extract(epoch FROM (report->>'issued_at')::timestamptz - now())) > 600 THEN
    RAISE EXCEPTION 'issued_at_not_now';
  END IF;
  IF report_kind NOT IN ('esg_passport', 'vsme_basic') THEN
    RAISE EXCEPTION 'kind_not_supported';
  END IF;
  IF snap->>'kind' IS DISTINCT FROM report_kind::text THEN
    RAISE EXCEPTION 'snapshot_mismatch';
  END IF;
  IF report_kind = 'vsme_basic' AND NOT private.vsme_allowed(org) THEN
    RAISE EXCEPTION 'plan_required';
  END IF;
  IF report->>'run_id' IS NOT NULL THEN
    SELECT * INTO run_row FROM public.calculation_runs r
      WHERE r.id = (report->>'run_id')::uuid AND r.organization_id = org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'run_not_found';
    END IF;
  ELSIF report_kind = 'esg_passport' OR jsonb_typeof(snap->'totals') = 'object' THEN
    -- Figures in a report always come from a stored calculation.
    RAISE EXCEPTION 'run_required';
  END IF;
  -- Both kinds print the company's registered name and ЕИК, and a calendar-year period.
  SELECT * INTO org_row FROM public.organizations o WHERE o.id = org;
  IF snap->'company'->>'legalName' IS DISTINCT FROM org_row.legal_name
     OR snap->'company'->>'eik' IS DISTINCT FROM org_row.eik
     OR snap->'period'->>'from' IS DISTINCT FROM p_from::text
     OR snap->'period'->>'to' IS DISTINCT FROM (report->>'period_to') THEN
    RAISE EXCEPTION 'snapshot_mismatch';
  END IF;
  -- Totals, when present, are exactly those of the calculation, for its period.
  IF run_row.id IS NOT NULL THEN
    IF run_row.period_from IS DISTINCT FROM p_from
       OR run_row.period_to IS DISTINCT FROM (report->>'period_to')::date
       OR jsonb_typeof(snap->'totals') IS DISTINCT FROM 'object'
       OR abs((snap->'totals'->>'scope1Kg')::numeric - run_row.scope1_kg) > 0.001
       OR abs((snap->'totals'->>'scope2LocationKg')::numeric - run_row.scope2_location_kg) > 0.001
       OR abs((snap->'totals'->>'scope2MarketKg')::numeric - run_row.scope2_market_kg) > 0.001
       OR abs((snap->'totals'->>'scope3Kg')::numeric - run_row.scope3_kg) > 0.001
       OR abs((snap->'totals'->>'totalKg')::numeric - run_row.total_kg) > 0.001 THEN
      RAISE EXCEPTION 'snapshot_mismatch';
    END IF;
  END IF;
  -- Step 2.9: with approval switched on, the content must equal an approved request exactly.
  IF org_row.require_approval THEN
    SELECT a.id INTO approval_id FROM public.report_approvals a
      WHERE a.organization_id = org AND a.kind = report_kind AND a.period_from = p_from
        AND a.status = 'approved' AND a.content = (snap - 'issue')
      ORDER BY a.decided_at DESC LIMIT 1
      FOR UPDATE;
    IF approval_id IS NULL THEN
      RAISE EXCEPTION 'approval_required';
    END IF;
  END IF;
  -- One issuer at a time per company, kind and period, so versions never collide.
  PERFORM pg_advisory_xact_lock(hashtext(org::text || report_kind::text || p_from::text));
  SELECT coalesce(max(version), 0) + 1 INTO next_version
    FROM public.reports
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from;
  IF (report->>'version')::integer IS DISTINCT FROM next_version
     OR (snap->'issue'->>'version')::integer IS DISTINCT FROM next_version THEN
    RAISE EXCEPTION 'version_conflict';
  END IF;

  INSERT INTO public.reports (
    organization_id, kind, run_id, period_from, period_to, locale, version, status,
    snapshot, snapshot_hash, verify_code, issued_at, valid_until, issued_by
  ) VALUES (
    org, report_kind, (report->>'run_id')::uuid, p_from, (report->>'period_to')::date,
    (report->>'locale')::public.locale, next_version, 'issued',
    snap, report->>'snapshot_hash', report->>'verify_code',
    (report->>'issued_at')::timestamptz, (report->>'valid_until')::date, auth.uid()
  ) RETURNING id INTO new_id;

  IF approval_id IS NOT NULL THEN
    UPDATE public.report_approvals SET status = 'used', report_id = new_id WHERE id = approval_id;
  END IF;
  UPDATE public.reports SET status = 'superseded', superseded_by = new_id
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from
      AND status = 'issued' AND id <> new_id;
  RETURN new_id;
END;
$$;
