-- Calculation runs (step 1.4): row-level security and one function that saves a run with its
-- lines in one transaction. Runs are immutable: there are no UPDATE or DELETE policies, so a
-- recalculation always makes a new run (emissions-calculation skill, rule 10).

CREATE FUNCTION private.run_in_org(run uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.calculation_runs r WHERE r.id = run AND r.organization_id = org
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.run_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.run_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- Results are company data: members read them; people who edit data start a calculation.
CREATE POLICY calculation_runs_select ON public.calculation_runs FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY calculation_runs_insert ON public.calculation_runs FOR INSERT TO authenticated
  WITH CHECK (private.has_role(organization_id, '{owner,admin,contributor}'));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.calculation_runs TO authenticated;
--> statement-breakpoint
CREATE POLICY emission_lines_select ON public.emission_lines FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY emission_lines_insert ON public.emission_lines FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.run_in_org(run_id, organization_id)
  );
--> statement-breakpoint
GRANT SELECT, INSERT ON public.emission_lines TO authenticated;
--> statement-breakpoint

-- Saves a run and its lines together. Runs as the caller, so the policies above apply.
CREATE FUNCTION public.save_calculation_run(run jsonb, lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  new_id uuid;
BEGIN
  IF jsonb_typeof(lines) <> 'array' THEN
    RAISE EXCEPTION 'lines_not_array';
  END IF;
  IF jsonb_array_length(lines) > 50000 THEN
    RAISE EXCEPTION 'too_many_lines';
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
REVOKE ALL ON FUNCTION public.save_calculation_run(jsonb, jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.save_calculation_run(jsonb, jsonb) TO authenticated;
