-- Row-level security for bank statement imports (step 1.2).
-- Bank transactions are raw financial data: only the company's own members see them (partner
-- and bank access comes with the grant scopes of step 3.8). Owners, admins and contributors
-- import (docs/plan/10-roles-permissions.md, "Upload bank files"); only owners and admins
-- delete an import, which removes its transactions with it.

-- Does this import belong to this organisation?
CREATE FUNCTION private.import_in_org(import uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT import IS NULL OR EXISTS (
    SELECT 1 FROM public.imports i WHERE i.id = import AND i.organization_id = org
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.import_in_org(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.import_in_org(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- Templates: global ones (organization_id NULL) are readable by every signed-in user and
-- are maintained by us through migrations; a company's own templates belong to it.
CREATE POLICY import_templates_select ON public.import_templates FOR SELECT TO authenticated
  USING (organization_id IS NULL OR private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY import_templates_insert ON public.import_templates FOR INSERT TO authenticated
  WITH CHECK (
    organization_id IS NOT NULL
    AND private.has_role(organization_id, '{owner,admin,contributor}')
  );
--> statement-breakpoint
CREATE POLICY import_templates_update ON public.import_templates FOR UPDATE TO authenticated
  USING (
    organization_id IS NOT NULL
    AND private.has_role(organization_id, '{owner,admin,contributor}')
  )
  WITH CHECK (
    organization_id IS NOT NULL
    AND private.has_role(organization_id, '{owner,admin,contributor}')
  );
--> statement-breakpoint
CREATE POLICY import_templates_delete ON public.import_templates FOR DELETE TO authenticated
  USING (organization_id IS NOT NULL AND private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

CREATE POLICY imports_select ON public.imports FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY imports_insert ON public.imports FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND created_by = (SELECT auth.uid())
  );
--> statement-breakpoint
CREATE POLICY imports_update ON public.imports FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'))
  WITH CHECK (private.has_role(organization_id, '{owner,admin,contributor}'));
--> statement-breakpoint
CREATE POLICY imports_delete ON public.imports FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

CREATE POLICY transactions_select ON public.transactions FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE POLICY transactions_insert ON public.transactions FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.import_in_org(import_id, organization_id)
  );
--> statement-breakpoint
CREATE POLICY transactions_update ON public.transactions FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin,contributor}'))
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin,contributor}')
    AND private.import_in_org(import_id, organization_id)
  );
--> statement-breakpoint
CREATE POLICY transactions_delete ON public.transactions FOR DELETE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_templates, public.imports,
  public.transactions TO authenticated;
--> statement-breakpoint

CREATE TRIGGER import_templates_updated_at BEFORE UPDATE ON public.import_templates
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER imports_updated_at BEFORE UPDATE ON public.imports
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER transactions_updated_at BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
