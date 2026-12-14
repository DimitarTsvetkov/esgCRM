-- Reports (step 1.7): row-level security, issue and withdraw functions, an immutability trigger
-- and the public verify function. Members read their reports; only owners and admins issue or
-- withdraw one, and only through the functions below (no direct INSERT/UPDATE/DELETE grants).

CREATE POLICY reports_select ON public.reports FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
GRANT SELECT ON public.reports TO authenticated;
--> statement-breakpoint
-- Verify-page views are read by owners and admins only; they are written by verify_report().
CREATE POLICY report_views_select ON public.report_views FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.reports r
    WHERE r.id = report_id AND private.has_role(r.organization_id, '{owner,admin}')
  ));
--> statement-breakpoint
GRANT SELECT ON public.report_views TO authenticated;
--> statement-breakpoint

-- Issued content never changes. Only the status moves forward:
-- issued -> superseded | revoked, superseded -> revoked.
CREATE FUNCTION private.reports_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.snapshot IS DISTINCT FROM OLD.snapshot
     OR NEW.snapshot_hash IS DISTINCT FROM OLD.snapshot_hash
     OR NEW.verify_code IS DISTINCT FROM OLD.verify_code
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.period_from IS DISTINCT FROM OLD.period_from
     OR NEW.period_to IS DISTINCT FROM OLD.period_to
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
     OR NEW.issued_by IS DISTINCT FROM OLD.issued_by
     OR (NEW.run_id IS DISTINCT FROM OLD.run_id AND NEW.run_id IS NOT NULL) THEN
    RAISE EXCEPTION 'report_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'issued' AND NEW.status IN ('superseded', 'revoked'))
    OR (OLD.status = 'superseded' AND NEW.status = 'revoked')
  ) THEN
    RAISE EXCEPTION 'report_status_transition';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reports_guard BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION private.reports_guard();
--> statement-breakpoint

-- Issues a report. The caller builds the snapshot and its hash; this checks the role, the run,
-- the version number, and marks the previous issued version of the same period as superseded.
CREATE FUNCTION public.issue_report(report jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  org uuid := (report->>'organization_id')::uuid;
  report_kind public.report_kind := (report->>'kind')::public.report_kind;
  p_from date := (report->>'period_from')::date;
  next_version integer;
  new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  -- The issue date is part of the hashed snapshot, so it comes from the caller; it must be now.
  IF abs(extract(epoch FROM (report->>'issued_at')::timestamptz - now())) > 600 THEN
    RAISE EXCEPTION 'issued_at_not_now';
  END IF;
  IF report->>'run_id' IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.calculation_runs r
    WHERE r.id = (report->>'run_id')::uuid AND r.organization_id = org
  ) THEN
    RAISE EXCEPTION 'run_not_found';
  END IF;
  -- One issuer at a time per company, kind and period, so versions never collide.
  PERFORM pg_advisory_xact_lock(hashtext(org::text || report_kind::text || p_from::text));
  SELECT coalesce(max(version), 0) + 1 INTO next_version
    FROM public.reports
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from;
  IF (report->>'version')::integer IS DISTINCT FROM next_version THEN
    RAISE EXCEPTION 'version_conflict';
  END IF;

  INSERT INTO public.reports (
    organization_id, kind, run_id, period_from, period_to, locale, version, status,
    snapshot, snapshot_hash, verify_code, issued_at, valid_until, issued_by
  ) VALUES (
    org, report_kind, (report->>'run_id')::uuid, p_from, (report->>'period_to')::date,
    (report->>'locale')::public.locale, next_version, 'issued',
    report->'snapshot', report->>'snapshot_hash', report->>'verify_code',
    (report->>'issued_at')::timestamptz, (report->>'valid_until')::date, auth.uid()
  ) RETURNING id INTO new_id;

  UPDATE public.reports SET status = 'superseded', superseded_by = new_id
    WHERE organization_id = org AND kind = report_kind AND period_from = p_from
      AND status = 'issued' AND id <> new_id;
  RETURN new_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.issue_report(jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.issue_report(jsonb) TO authenticated;
--> statement-breakpoint

-- Withdraws a report with a reason. The verify page then says "Withdrawn".
CREATE FUNCTION public.revoke_report(report_id uuid, reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  org uuid;
BEGIN
  SELECT organization_id INTO org FROM public.reports WHERE id = report_id;
  IF org IS NULL OR auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  UPDATE public.reports
    SET status = 'revoked', revoked_at = now(), revoked_by = auth.uid(),
        revoke_reason = btrim(reason)
    WHERE id = report_id AND status IN ('issued', 'superseded');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'already_revoked';
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.revoke_report(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.revoke_report(uuid, text) TO authenticated;
--> statement-breakpoint

-- The public verify page: given a code, returns only what the page may show
-- (report-certificate-pdf skill, rule 4) and records the view without raw IP addresses.
CREATE FUNCTION public.verify_report(code text, ip_hash text DEFAULT NULL, ua_hash text DEFAULT NULL)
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
    'totals', r.snapshot->'totals',
    'intensity', r.snapshot->'intensity',
    'issued_at', r.issued_at,
    'valid_until', r.valid_until,
    'revoked_at', r.revoked_at,
    'snapshot_hash', r.snapshot_hash,
    'newer_code', newest,
    'assured', r.assured_at IS NOT NULL
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.verify_report(text, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.verify_report(text, text, text) TO anon, authenticated;
