-- Categorisation (step 1.3): the taxonomy rows, row-level security, and one function that
-- records category decisions. Taxonomy v1 must match packages/factors/src/taxonomy.ts
-- (checked by packages/db/test/categorisation.test.ts).

INSERT INTO public.esg_categories
  (code, name_bg, name_en, scope, s3_category, excluded, sort_order, taxonomy_version)
VALUES
  ('fuel.diesel', 'Дизелово гориво', 'Diesel fuel', 1, NULL, false, 1, 1),
  ('fuel.petrol', 'Бензин', 'Petrol', 1, NULL, false, 2, 1),
  ('fuel.lpg_vehicle', 'Автогаз (пропан-бутан)', 'LPG (vehicles)', 1, NULL, false, 3, 1),
  ('heat.natural_gas', 'Природен газ', 'Natural gas', 1, NULL, false, 4, 1),
  ('refrigerant', 'Хладилен агент', 'Refrigerant refill', 1, NULL, false, 5, 1),
  ('electricity.grid', 'Електроенергия', 'Electricity', 2, NULL, false, 6, 1),
  ('heat.district', 'Топлоенергия (парно)', 'District heating', 2, NULL, false, 7, 1),
  ('travel.air', 'Самолетни билети', 'Flights', 3, 6, false, 8, 1),
  ('travel.rail_bus', 'Влак и автобус', 'Rail and bus', 3, 6, false, 9, 1),
  ('travel.taxi_rideshare', 'Такси', 'Taxi and ride-hailing', 3, 6, false, 10, 1),
  ('travel.hotel', 'Хотели', 'Hotels', 3, 6, false, 11, 1),
  ('freight.road', 'Транспорт и куриерски услуги', 'Road freight and courier', 3, 4, false, 12, 1),
  ('services.it_cloud', 'ИТ и облачни услуги', 'IT and cloud services', 3, 1, false, 13, 1),
  ('services.telecom', 'Телекомуникации', 'Telecom', 3, 1, false, 14, 1),
  ('services.professional', 'Професионални услуги', 'Professional services', 3, 1, false, 15, 1),
  ('goods.office', 'Офис консумативи', 'Office supplies', 3, 1, false, 16, 1),
  ('goods.it_hardware', 'Компютърна техника', 'IT hardware', 3, 2, false, 17, 1),
  ('goods.food_catering', 'Храна и кетъринг', 'Food and catering', 3, 1, false, 18, 1),
  ('goods.raw_materials', 'Суровини и материали', 'Raw materials', 3, 1, false, 19, 1),
  ('capital.vehicles', 'Закупуване или лизинг на МПС', 'Vehicle purchase or lease', 3, 2, false, 20, 1),
  ('capital.machinery', 'Машини и оборудване', 'Machinery', 3, 2, false, 21, 1),
  ('waste.services', 'Услуги по отпадъци', 'Waste services', 3, 5, false, 22, 1),
  ('water.supply', 'Водоснабдяване', 'Water supply', 3, 1, false, 23, 1),
  ('rent.premises', 'Наем', 'Rent', 3, 8, false, 24, 1),
  ('insurance_finance', 'Застраховки и банкови такси', 'Insurance and bank fees', 3, 1, false, 25, 1),
  ('excluded.payroll', 'Заплати', 'Salaries', NULL, NULL, true, 26, 1),
  ('excluded.tax', 'Данъци и осигуровки', 'Taxes and social security', NULL, NULL, true, 27, 1),
  ('excluded.transfer', 'Вътрешен превод', 'Internal transfer', NULL, NULL, true, 28, 1),
  ('excluded.loan', 'Погасяване на кредит', 'Loan repayments', NULL, NULL, true, 29, 1),
  ('excluded.income', 'Постъпления и възстановени суми', 'Income and refunds', NULL, NULL, true, 30, 1),
  ('unknown', 'Неизвестно', 'Unknown', NULL, NULL, false, 31, 1);
--> statement-breakpoint

-- Does this transaction belong to this organisation?
CREATE FUNCTION private.transaction_in_org(tx uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.transactions t WHERE t.id = tx AND t.organization_id = org
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.transaction_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.transaction_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- The taxonomy is public reference data; it changes only through migrations.
CREATE POLICY esg_categories_select ON public.esg_categories FOR SELECT TO anon, authenticated
  USING (true);
--> statement-breakpoint
GRANT SELECT ON public.esg_categories TO anon, authenticated;
--> statement-breakpoint

-- Category decisions are company data: members read them, people who edit data write them.
CREATE POLICY categorizations_select ON public.categorizations FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY categorizations_insert ON public.categorizations FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.transaction_in_org(transaction_id, organization_id)
  );
--> statement-breakpoint
CREATE POLICY categorizations_update ON public.categorizations FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'))
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.transaction_in_org(transaction_id, organization_id)
  );
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.categorizations TO authenticated;
--> statement-breakpoint

CREATE POLICY categorization_rules_select ON public.categorization_rules FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY categorization_rules_insert ON public.categorization_rules FOR INSERT TO authenticated
  WITH CHECK (private.has_role(organization_id, '{owner,admin,contributor}'));
--> statement-breakpoint
CREATE POLICY categorization_rules_update ON public.categorization_rules FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'))
  WITH CHECK (private.has_role(organization_id, '{owner,admin,contributor}'));
--> statement-breakpoint
CREATE POLICY categorization_rules_delete ON public.categorization_rules FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categorization_rules TO authenticated;
--> statement-breakpoint
CREATE TRIGGER categorization_rules_updated_at BEFORE UPDATE ON public.categorization_rules
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- Records category decisions in one go: closes the previous decision, stores the new one and
-- updates the transaction (category, status, excluded flag). Runs with the caller's rights, so
-- row-level security still decides who may do it. An automatic decision (rule or AI) never
-- replaces one a person confirmed. Returns how many transactions were changed.
--
-- items: [{ transaction_id, category_code, source, status, confidence?, reason?, model?,
--           prompt_version?, rule_id? }]
CREATE FUNCTION public.apply_categorizations(items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  item jsonb;
  tx record;
  cat record;
  changed integer := 0;
BEGIN
  IF jsonb_typeof(items) <> 'array' OR jsonb_array_length(items) > 1000 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(items) LOOP
    SELECT t.id, t.organization_id, t.categorization_status INTO tx
      FROM public.transactions t WHERE t.id = (item->>'transaction_id')::uuid;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF tx.categorization_status = 'confirmed' AND item->>'source' <> 'user' THEN CONTINUE; END IF;
    SELECT c.code, c.excluded INTO cat FROM public.esg_categories c WHERE c.code = item->>'category_code';
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown_category'; END IF;

    UPDATE public.categorizations SET is_current = false
      WHERE transaction_id = tx.id AND is_current;
    INSERT INTO public.categorizations
      (organization_id, transaction_id, category_code, source, confidence, reason, model,
       prompt_version, rule_id, decided_by)
    VALUES
      (tx.organization_id, tx.id, cat.code, (item->>'source')::public.categorization_source,
       (item->>'confidence')::numeric, left(item->>'reason', 300), item->>'model',
       item->>'prompt_version', (item->>'rule_id')::uuid,
       CASE WHEN item->>'source' = 'user' THEN (SELECT auth.uid()) END);
    UPDATE public.transactions SET
      category_code = cat.code,
      categorization_status = (item->>'status')::public.categorization_status,
      category_source = (item->>'source')::public.categorization_source,
      category_confidence = (item->>'confidence')::numeric,
      excluded = cat.excluded,
      exclusion_reason = CASE WHEN cat.excluded THEN cat.code END
    WHERE id = tx.id;
    changed := changed + 1;
  END LOOP;
  RETURN changed;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.apply_categorizations(jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.apply_categorizations(jsonb) TO authenticated;
