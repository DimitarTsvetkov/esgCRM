-- Step 2.6: the VSME Basic report (report kind vsme_basic) and ESG Passport v2.
-- issue_report() gains the checks for a VSME report; verify_report() also returns the score
-- band of a passport (only when the score is not preliminary) and works for both kinds.

-- The VSME report is a Growth (and trial) feature, like share links.
CREATE FUNCTION private.vsme_allowed(org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_paid_access(org) AND EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.organization_id = org AND s.plan IN ('trial', 'growth')
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.vsme_allowed(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.vsme_allowed(uuid) TO authenticated;
--> statement-breakpoint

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
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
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

  UPDATE public.reports SET status = 'superseded', superseded_by = new_id
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from
      AND status = 'issued' AND id <> new_id;
  RETURN new_id;
END;
$$;
--> statement-breakpoint

-- The public verify page. Adds the score band of a passport (never a preliminary one).
CREATE OR REPLACE FUNCTION public.verify_report(code text, ip_hash text DEFAULT NULL, ua_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.reports;
  newest text;
BEGIN
  SELECT * INTO r FROM public.reports WHERE verify_code = code AND status <> 'draft';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.report_views (report_id, ip_hash, user_agent_hash)
    VALUES (r.id, left(ip_hash, 64), left(ua_hash, 64));
  IF r.status = 'superseded' THEN
    SELECT verify_code INTO newest FROM public.reports
      WHERE organization_id = r.organization_id AND kind = r.kind
        AND period_from = r.period_from AND status = 'issued'
      ORDER BY version DESC LIMIT 1;
  END IF;
  RETURN jsonb_build_object(
    'kind', r.kind,
    'status', CASE WHEN r.status = 'issued' AND r.valid_until < current_date THEN 'expired'
                   ELSE r.status::text END,
    'verify_code', r.verify_code,
    'version', r.version,
    'legal_name', r.snapshot->'company'->>'legalName',
    'eik', r.snapshot->'company'->>'eik',
    'period_from', r.period_from,
    'period_to', r.period_to,
    'totals', CASE WHEN jsonb_typeof(r.snapshot->'totals') = 'object' THEN r.snapshot->'totals' END,
    'intensity', CASE WHEN jsonb_typeof(r.snapshot->'intensity') = 'object' THEN r.snapshot->'intensity' END,
    'score', CASE WHEN r.snapshot->'score'->>'preliminary' = 'false'
                       AND r.snapshot->'score'->>'band' IS NOT NULL
                  THEN jsonb_build_object('band', r.snapshot->'score'->>'band',
                                          'total', (r.snapshot->'score'->>'total')::integer)
             END,
    'issued_at', r.issued_at,
    'valid_until', r.valid_until,
    'revoked_at', r.revoked_at,
    'snapshot_hash', r.snapshot_hash,
    'newer_code', newest,
    'assured', r.assured_at IS NOT NULL
  );
END;
$$;
