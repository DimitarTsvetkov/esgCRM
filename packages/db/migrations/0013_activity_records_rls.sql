-- Activity records (step 1.5): taxonomy v2 rows, row-level security and updated_at.
-- Taxonomy v2 must match packages/factors/src/taxonomy.ts (packages/db/test/categorisation.test.ts).

INSERT INTO public.esg_categories
  (code, name_bg, name_en, scope, s3_category, excluded, sort_order, taxonomy_version)
VALUES
  ('fuel.cng_vehicle', 'Метан (CNG) за автомобили', 'CNG (vehicles)', 1, NULL, false, 32, 2),
  ('heat.other_fuels', 'Други горива за отопление (нафта, пропан-бутан, въглища, дърва)', 'Other heating fuels (oil, LPG, coal, wood)', 1, NULL, false, 33, 2);
--> statement-breakpoint

CREATE FUNCTION private.vehicle_in_org(vehicle uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = vehicle AND v.organization_id = org);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.vehicle_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.vehicle_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- Company data: members read; people who edit data add, correct and remove quantities. A site,
-- vehicle or payment named on a record must belong to the same company.
CREATE POLICY activity_records_select ON public.activity_records FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY activity_records_insert ON public.activity_records FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND (site_id IS NULL OR private.site_in_org(site_id, organization_id))
    AND (vehicle_id IS NULL OR private.vehicle_in_org(vehicle_id, organization_id))
    AND (transaction_id IS NULL OR private.transaction_in_org(transaction_id, organization_id))
  );
--> statement-breakpoint
CREATE POLICY activity_records_update ON public.activity_records FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'))
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND (site_id IS NULL OR private.site_in_org(site_id, organization_id))
    AND (vehicle_id IS NULL OR private.vehicle_in_org(vehicle_id, organization_id))
    AND (transaction_id IS NULL OR private.transaction_in_org(transaction_id, organization_id))
  );
--> statement-breakpoint
CREATE POLICY activity_records_delete ON public.activity_records FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_records TO authenticated;
--> statement-breakpoint
CREATE TRIGGER activity_records_updated_at BEFORE UPDATE ON public.activity_records
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
