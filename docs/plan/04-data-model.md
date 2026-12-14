# 04: Data model (v1)

Conventions: `uuid` primary keys, `created_at`/`updated_at` timestamptz, `organization_id` on every tenant table, RLS enabled, money and emissions as `numeric(20,6)`, enums as Postgres enums or check constraints.

## 1. Tenancy & identity

```
organizations(id, type[sme|partner|bank|buyer|assurer|platform], legal_name, eik, vat_no,
              nace_code, size_band[micro|small|medium|large], country, default_locale[bg|en],
              employees_fte, revenue_eur, reporting_year_start_month, logo_path, brand_color)
users(id = auth.users.id, full_name, locale, avatar_path)
memberships(id, organization_id, user_id, role[owner|admin|contributor|viewer], status)
access_grants(id, grantor_org_id, grantee_org_id, scope[full|reports_only|request:{id}],
              granted_by, expires_at, revoked_at)
sites(id, organization_id, name, type[office|warehouse|plant|shop|other], address, country,
      lat, lng, floor_area_m2)
vehicles(id, organization_id, site_id, kind[car|van|truck|other], fuel[diesel|petrol|lpg|cng|ev|hybrid],
         count, plate_optional)
```

## 2. Ingestion

```
data_sources(id, organization_id, kind[upload|open_banking|accounting|manual], provider, status,
             consent_expires_at, last_synced_at, token_encrypted)
imports(id, organization_id, data_source_id, file_path, file_hash, template_id, status,
        rows_total, rows_imported, rows_duplicate, rows_error, period_from, period_to, error_report jsonb)
import_templates(id, organization_id NULL=global, bank_name, detection jsonb, column_map jsonb,
                 date_format, decimal_sep, encoding)
transactions(id, organization_id, import_id, account_ref, booked_at date, amount numeric,
             currency, amount_eur numeric, direction[in|out], description, counterparty_name,
             counterparty_norm, mcc, dedupe_hash UNIQUE(organization_id, dedupe_hash),
             excluded bool, exclusion_reason)
```

## 3. Categorisation

```
esg_categories(id, code, parent_code, name_bg, name_en, scope[1|2|3|none], s3_category int NULL,
               default_unit, factor_key, is_emission_relevant)      -- global taxonomy, versioned
categorizations(id, organization_id, transaction_id, category_id, source[rule_org|rule_global|ai|user],
                confidence numeric, reason, model, prompt_version, decided_by, decided_at, is_current)
categorization_rules(id, organization_id NULL=global, match jsonb (counterparty_norm / regex / mcc),
                     category_id, priority, created_from_override_id)
```

## 4. Activity data & factors

```
activity_records(id, organization_id, site_id, vehicle_id, transaction_id NULL, category_id,
                 period_from, period_to, quantity numeric, unit, source[bill_ocr|manual|derived|supplier],
                 evidence_id, confirmed_by)
factor_sets(id, name, source[DESNZ|EEA|AIB|EXIOBASE|CLIMATIQ|CUSTOM], version, year, published_at,
            status[draft|published|retired], license_note)
emission_factors(id, factor_set_id, factor_key, country, unit_in, kg_co2e_per_unit numeric,
                 co2, ch4, n2o, gwp_basis[AR5|AR6], method[activity|spend], valid_from, valid_to, notes)
```

## 5. Results

```
calculation_runs(id, organization_id, period_from, period_to, factor_set_versions jsonb,
                 engine_version, triggered_by, status, started_at, finished_at)
emission_lines(id, organization_id, calculation_run_id, source_type[transaction|activity],
               source_id, site_id, category_id, scope, s3_category, method, quality_tier[1..4],
               quantity, unit, spend_eur, factor_id, kg_co2e numeric, booked_month date)
-- materialised views: mv_emissions_monthly, mv_emissions_by_category, mv_energy_mix
scores(id, organization_id, calculation_run_id, methodology_version, e_score, s_score, g_score,
       total_score, band[A..E], completeness_pct, breakdown jsonb)
targets(id, organization_id, base_year, base_kg_co2e, target_year, reduction_pct, scopes text[])
actions(id, organization_id, library_key, title, owner_user_id, due_date, status, est_reduction_kg, cost_band)
```

## 6. Questionnaires (VSME)

```
catalogues(id, code[VSME], version, module[basic|comprehensive], definition jsonb)  -- from YAML
datapoints(id, catalogue_id, code[B3.1...], type[number|text|bool|select|table], unit, required)
datapoint_values(id, organization_id, reporting_period, datapoint_id, value jsonb, status
                 [empty|draft|complete|approved|not_applicable], na_reason, owner_user_id,
                 source[calc|manual|import], evidence_ids uuid[], updated_by)
datapoint_value_history(...)  -- trigger-maintained
comments(id, organization_id, target_type, target_id, body, author_id, resolved)
```

## 7. Reports

```
reports(id, organization_id, kind[green_passport|vsme_basic|vsme_comprehensive|data_export],
        period_from, period_to, locale, version, status[draft|issued|superseded|revoked],
        snapshot jsonb, snapshot_hash, pdf_path, verify_code UNIQUE, issued_at, valid_until,
        assured_by_org_id NULL, assured_at)
share_links(id, organization_id, report_id, token, recipient_email, expires_at, revoked_at, view_count)
report_views(id, share_link_id NULL, report_id, viewed_at, ip_hash, user_agent_hash)
```

## 8. CRM

```
crm_accounts(id, owner_org_id, linked_org_id NULL, name, eik, nace_code, size_band,
             relationship_manager_id, stage_id, tags text[], custom jsonb)
crm_contacts(id, owner_org_id, account_id, full_name, email, phone, role, locale, consent jsonb)
crm_pipelines(id, owner_org_id, name); crm_stages(id, pipeline_id, name_bg, name_en, position, kind)
data_requests(id, requester_org_id, recipient_account_id, recipient_org_id NULL, template[vsme_basic|
              carbon_snapshot|custom], custom_questionnaire_id, due_date, status[sent|opened|in_progress|
              submitted|accepted|rejected|expired], shared_report_id, reminder_schedule jsonb)
tasks(id, owner_org_id, title, assignee_id, due_date, status, related_type, related_id)
notes(id, owner_org_id, body, author_id, related_type, related_id)
activities(id, owner_org_id, type, actor_user_id, actor_org_id, related_type, related_id,
           payload jsonb, occurred_at)  -- written ONLY by the event consumer
```

## 9. Platform

```
domain_events_outbox(id, type, organization_id, payload jsonb, created_at, processed_at)
audit_log(id, organization_id, actor_user_id, acting_as_org_id, action, target_type, target_id,
          before jsonb, after jsonb, ip_hash, at)                      -- append-only
subscriptions(id, organization_id, stripe_customer_id, plan, seats, status, current_period_end)
feature_flags via PostHog; ai_eval_runs(id, prompt_version, model, dataset, accuracy, cost, at)
```

## 10. Key invariants (enforce with tests)

1. An issued report is never modified, only superseded or revoked.
2. Each `emission_line` has exactly one factor and one current categorisation source.
3. `sum(emission_lines.kg_co2e)` for a run equals the dashboard totals equals the report snapshot totals.
4. Cross-tenant reads return 0 rows unless an `access_grant` covers them.
5. `activities` and `audit_log` are append-only (no UPDATE or DELETE grants).
