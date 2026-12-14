-- Step 2.9: switching "approval required" on or off is recorded in the change log
-- (team page), like role changes. Owners and admins make the change (organizations_update).
CREATE FUNCTION private.organizations_audit_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.require_approval IS DISTINCT FROM OLD.require_approval THEN
    PERFORM private.audit(NEW.id, 'org.approval_changed', NULL,
      jsonb_build_object('to', NEW.require_approval));
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organizations_audit_approval AFTER UPDATE OF require_approval ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.organizations_audit_approval();
