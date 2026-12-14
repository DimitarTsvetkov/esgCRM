-- Step 1.9 review fixes: the figures on an ESG Passport can be traced back unchanged.
-- 1. A calculation run's totals must equal the sum of its lines (and the counts must match).
-- 2. A passport's snapshot must carry exactly its run's totals and period, and the company's
--    registered name and ЕИК, so nobody can issue a passport with figures of their own.

CREATE OR REPLACE FUNCTION public.save_calculation_run(run jsonb, lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  new_id uuid;
  s1 numeric; s2l numeric; s2m numeric; s3 numeric;
  n_factored integer; n_unfactored integer;
  tolerance numeric;
BEGIN
  IF jsonb_typeof(lines) <> 'array' THEN
    RAISE EXCEPTION 'lines_not_array';
  END IF;
  IF jsonb_array_length(lines) > 50000 THEN
    RAISE EXCEPTION 'too_many_lines';
  END IF;
  -- The run's totals must be the sum of its lines (scope 2: location and market kept apart),
  -- and the total must be Scope 1 + Scope 2 location-based + Scope 3. Each line is stored with six
  -- decimals, so a tiny rounding difference is allowed.
  SELECT
    coalesce(sum((l->>'kg_co2e')::numeric) FILTER (WHERE (l->>'scope')::int = 1), 0),
    coalesce(sum((l->>'kg_co2e')::numeric) FILTER (WHERE (l->>'scope')::int = 2 AND l->>'scope2_method' = 'location'), 0),
    coalesce(sum((l->>'kg_co2e')::numeric) FILTER (WHERE (l->>'scope')::int = 2 AND l->>'scope2_method' = 'market'), 0),
    coalesce(sum((l->>'kg_co2e')::numeric) FILTER (WHERE (l->>'scope')::int = 3), 0),
    count(*) FILTER (WHERE l->>'kg_co2e' IS NOT NULL),
    count(*) FILTER (WHERE l->>'kg_co2e' IS NULL)
  INTO s1, s2l, s2m, s3, n_factored, n_unfactored
  FROM jsonb_array_elements(lines) AS l;
  tolerance := 0.000001 * (n_factored + 1);
  IF abs(s1 - (run->>'scope1_kg')::numeric) > tolerance
     OR abs(s2l - (run->>'scope2_location_kg')::numeric) > tolerance
     OR abs(s2m - (run->>'scope2_market_kg')::numeric) > tolerance
     OR abs(s3 - (run->>'scope3_kg')::numeric) > tolerance
     OR abs((run->>'total_kg')::numeric - ((run->>'scope1_kg')::numeric
          + (run->>'scope2_location_kg')::numeric + (run->>'scope3_kg')::numeric)) > 0.000001
     OR (run->>'line_count')::integer IS DISTINCT FROM n_factored
     OR (run->>'unfactored_count')::integer IS DISTINCT FROM n_unfactored THEN
    RAISE EXCEPTION 'run_totals_mismatch' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.calculation_runs (
    organization_id, period_from, period_to, engine_version, factor_sets,
    scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg,
    line_count, unfactored_count, triggered_by
  ) VALUES (
    (run->>'organization_id')::uuid, (run->>'period_from')::date, (run->>'period_to')::date,
    run->>'engine_version', run->'factor_sets',
    (run->>'scope1_kg')::numeric, (run->>'scope2_location_kg')::numeric,
    (run->>'scope2_market_kg')::numeric, (run->>'scope3_kg')::numeric,
    (run->>'total_kg')::numeric,
    (run->>'line_count')::integer, (run->>'unfactored_count')::integer, auth.uid()
  ) RETURNING id INTO new_id;

  INSERT INTO public.emission_lines (
    organization_id, run_id, source_type, source_id, category_code, scope, s3_category,
    scope2_method, method, quality_tier, quantity, unit, spend_eur, spend_eur_factor_basis,
    factor_id, factor_set_id, factor_set_version, match_step, kg_co2e, unfactored_reason,
    booked_month
  )
  SELECT
    (run->>'organization_id')::uuid, new_id,
    (l->>'source_type')::public.emission_source_type, (l->>'source_id')::uuid,
    l->>'category_code', (l->>'scope')::smallint, (l->>'s3_category')::smallint,
    l->>'scope2_method', (l->>'method')::public.emission_method,
    (l->>'quality_tier')::smallint, (l->>'quantity')::numeric, l->>'unit',
    (l->>'spend_eur')::numeric, (l->>'spend_eur_factor_basis')::numeric,
    l->>'factor_id', l->>'factor_set_id', (l->>'factor_set_version')::integer,
    l->>'match_step', (l->>'kg_co2e')::numeric, l->>'unfactored_reason',
    (l->>'booked_month')::date
  FROM jsonb_array_elements(lines) AS l;
  RETURN new_id;
END;
$$;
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
  snap jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  -- The issue date is part of the hashed snapshot, so it comes from the caller; it must be now.
  IF abs(extract(epoch FROM (report->>'issued_at')::timestamptz - now())) > 600 THEN
    RAISE EXCEPTION 'issued_at_not_now';
  END IF;
  IF report->>'run_id' IS NOT NULL THEN
    SELECT * INTO run_row FROM public.calculation_runs r
      WHERE r.id = (report->>'run_id')::uuid AND r.organization_id = org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'run_not_found';
    END IF;
  ELSIF report_kind = 'esg_passport' THEN
    RAISE EXCEPTION 'run_required';
  END IF;
  -- A passport shows exactly the figures of its calculation, for that calculation's period, and
  -- the company's registered name and ЕИК. Totals are printed with three decimals.
  IF report_kind = 'esg_passport' THEN
    snap := report->'snapshot';
    SELECT * INTO org_row FROM public.organizations o WHERE o.id = org;
    IF snap->'period'->>'from' IS DISTINCT FROM run_row.period_from::text
       OR snap->'period'->>'to' IS DISTINCT FROM run_row.period_to::text
       OR p_from IS DISTINCT FROM run_row.period_from
       OR (report->>'period_to')::date IS DISTINCT FROM run_row.period_to
       OR abs((snap->'totals'->>'scope1Kg')::numeric - run_row.scope1_kg) > 0.001
       OR abs((snap->'totals'->>'scope2LocationKg')::numeric - run_row.scope2_location_kg) > 0.001
       OR abs((snap->'totals'->>'scope2MarketKg')::numeric - run_row.scope2_market_kg) > 0.001
       OR abs((snap->'totals'->>'scope3Kg')::numeric - run_row.scope3_kg) > 0.001
       OR abs((snap->'totals'->>'totalKg')::numeric - run_row.total_kg) > 0.001 THEN
      RAISE EXCEPTION 'snapshot_mismatch';
    END IF;
    IF snap->'company'->>'legalName' IS DISTINCT FROM org_row.legal_name
       OR snap->'company'->>'eik' IS DISTINCT FROM org_row.eik THEN
      RAISE EXCEPTION 'snapshot_mismatch';
    END IF;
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
