-- Billing (step 1.8): trial on sign-up, plan limits enforced in the database, the app's own
-- invoices with one gap-free ten-digit series (Bulgarian VAT Act, art. 114).
-- Plan limits here must match packages/billing/src/plans.ts (a test checks both).

-- ── subscriptions ────────────────────────────────────────────────────────────
-- Members read their organisation's plan. Only the Stripe webhook (service role) writes.
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
  USING (private.has_role(organization_id));
--> statement-breakpoint
CREATE TRIGGER subscriptions_updated_at BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- Every new SME starts a 14-day trial, no card needed. Partner, bank and buyer organisations
-- are not billed in this step.
CREATE FUNCTION private.start_trial() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.type = 'sme' THEN
    INSERT INTO public.subscriptions (organization_id, plan, status, trial_ends_at)
      VALUES (NEW.id, 'trial', 'trialing', now() + interval '14 days')
      ON CONFLICT (organization_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organizations_start_trial AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.start_trial();
--> statement-breakpoint

-- Existing SMEs get a fresh 14-day trial from today, so nobody loses access to their data.
INSERT INTO public.subscriptions (organization_id, plan, status, trial_ends_at)
  SELECT o.id, 'trial', 'trialing', now() + interval '14 days'
  FROM public.organizations o
  WHERE o.type = 'sme'
  ON CONFLICT (organization_id) DO NOTHING;
--> statement-breakpoint

-- Can this organisation add data and issue reports? Viewing and exporting stay open even when a
-- plan ends, so a company never loses sight of its own data.
CREATE FUNCTION private.has_paid_access(org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN (SELECT o.type FROM public.organizations o WHERE o.id = org) IS DISTINCT FROM 'sme' THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.organization_id = org
        AND (
          s.status IN ('active', 'past_due')
          OR (s.status = 'trialing' AND (s.trial_ends_at IS NULL OR s.trial_ends_at > now()))
        )
    )
  END;
$$;
--> statement-breakpoint

-- Most people (members + open invitations) the plan allows; NULL = no limit.
CREATE FUNCTION private.member_limit(org uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN (SELECT o.type FROM public.organizations o WHERE o.id = org) IS DISTINCT FROM 'sme' THEN NULL
    WHEN NOT private.has_paid_access(org) THEN 0
    ELSE (
      SELECT CASE s.plan WHEN 'starter' THEN 2 WHEN 'growth' THEN 5 ELSE 5 END
      FROM public.subscriptions s WHERE s.organization_id = org
    )
  END;
$$;
--> statement-breakpoint
CREATE FUNCTION private.members_used(org uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (
    (SELECT count(*) FROM public.memberships m
      WHERE m.organization_id = org AND m.status = 'active')
    + (SELECT count(*) FROM public.invitations i
      WHERE i.organization_id = org AND i.accepted_at IS NULL AND i.revoked_at IS NULL
        AND i.expires_at > now())
  )::integer;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.start_trial() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.has_paid_access(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.member_limit(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.members_used(uuid) FROM PUBLIC;
--> statement-breakpoint

-- New uploads, calculations and reports need a plan or a running trial.
CREATE FUNCTION private.require_paid_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.has_paid_access(NEW.organization_id) THEN
    RAISE EXCEPTION 'plan_required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.require_paid_access() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER imports_require_plan BEFORE INSERT ON public.imports
  FOR EACH ROW EXECUTE FUNCTION private.require_paid_access();
--> statement-breakpoint
CREATE TRIGGER calculation_runs_require_plan BEFORE INSERT ON public.calculation_runs
  FOR EACH ROW EXECUTE FUNCTION private.require_paid_access();
--> statement-breakpoint
CREATE TRIGGER reports_require_plan BEFORE INSERT ON public.reports
  FOR EACH ROW EXECUTE FUNCTION private.require_paid_access();
--> statement-breakpoint

-- Invitations: same as before, plus the plan's limit on people.
CREATE OR REPLACE FUNCTION public.create_invitation(org uuid, invitee_email text, invitee_role public.membership_role)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  clean_email text := lower(trim(invitee_email));
  token text;
  limit_n integer;
BEGIN
  IF uid IS NULL OR NOT private.has_role(org, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF invitee_role = 'owner' THEN
    RAISE EXCEPTION 'owner_role_not_invitable' USING ERRCODE = 'check_violation';
  END IF;
  IF clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.memberships m JOIN auth.users u ON u.id = m.user_id
    WHERE m.organization_id = org AND lower(u.email) = clean_email
  ) THEN
    RAISE EXCEPTION 'already_member' USING ERRCODE = 'unique_violation';
  END IF;

  -- Re-inviting the same address replaces the open invitation, so it does not count twice.
  limit_n := private.member_limit(org);
  IF limit_n IS NOT NULL AND private.members_used(org) - (
    SELECT count(*) FROM public.invitations i
    WHERE i.organization_id = org AND i.email = clean_email
      AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
  ) >= limit_n THEN
    RAISE EXCEPTION 'member_limit' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.invitations SET revoked_at = now()
    WHERE organization_id = org AND email = clean_email
      AND accepted_at IS NULL AND revoked_at IS NULL;

  -- Two random UUIDs: 244 bits of randomness from Postgres' secure generator.
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO public.invitations (organization_id, email, role, token_hash, invited_by)
    VALUES (org, clean_email, invitee_role, private.hash_token(token), uid);
  RETURN token;
END;
$$;

--> statement-breakpoint

-- ── invoices ─────────────────────────────────────────────────────────────────
-- Owners see their organisation's invoices (billing is owner-only, docs/plan/10).
CREATE POLICY invoices_select ON public.invoices FOR SELECT TO authenticated
  USING (organization_id IS NOT NULL AND private.has_role(organization_id, '{owner}'));
--> statement-breakpoint

-- Invoices never change and are never deleted. The only change allowed is losing the link to an
-- organisation that was deleted; the copy of the buyer's details stays on the invoice.
CREATE FUNCTION private.invoices_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'invoices_are_permanent' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.organization_id IS NULL AND OLD.organization_id IS NOT NULL
     AND (to_jsonb(NEW) - 'organization_id') = (to_jsonb(OLD) - 'organization_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'invoices_are_permanent' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION private.invoices_guard();
--> statement-breakpoint

INSERT INTO public.invoice_series (id, next_number) VALUES (1, 1) ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE TRIGGER invoice_series_updated_at BEFORE UPDATE ON public.invoice_series
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

-- Records an invoice with the next number of the series. The counter row is locked and moved in
-- the same transaction as the insert, so numbers have no gaps and no repeats. Calling it twice for
-- the same Stripe invoice returns the first one (webhooks can be delivered more than once).
-- Service role only: called by the Stripe webhook.
CREATE FUNCTION public.record_invoice(invoice jsonb) RETURNS TABLE (id uuid, number text, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  existing record;
  n bigint;
  new_id uuid;
  inv_kind public.invoice_kind := coalesce((invoice->>'kind')::public.invoice_kind, 'invoice');
BEGIN
  IF invoice->>'stripe_invoice_id' IS NOT NULL THEN
    SELECT i.id, i.number INTO existing FROM public.invoices i
      WHERE i.stripe_invoice_id = invoice->>'stripe_invoice_id' AND i.kind = inv_kind;
    IF FOUND THEN
      RETURN QUERY SELECT existing.id, existing.number, false;
      RETURN;
    END IF;
  END IF;

  UPDATE public.invoice_series s SET next_number = s.next_number + 1
    WHERE s.id = 1 RETURNING s.next_number - 1 INTO n;
  IF n IS NULL THEN
    RAISE EXCEPTION 'invoice_series_missing';
  END IF;

  INSERT INTO public.invoices (organization_id, kind, number, issue_date, tax_event_date, currency,
    seller, buyer, lines, subtotal_cents, vat_cents, total_cents, vat_rate, vat_treatment,
    payment_method, paid_at, stripe_invoice_id, related_invoice_id)
  VALUES (
    (invoice->>'organization_id')::uuid, inv_kind, lpad(n::text, 10, '0'),
    (invoice->>'issue_date')::date, (invoice->>'tax_event_date')::date, invoice->>'currency',
    invoice->'seller', invoice->'buyer', invoice->'lines',
    (invoice->>'subtotal_cents')::bigint, (invoice->>'vat_cents')::bigint,
    (invoice->>'total_cents')::bigint, (invoice->>'vat_rate')::numeric,
    (invoice->>'vat_treatment')::public.vat_treatment,
    coalesce(invoice->>'payment_method', 'card'), (invoice->>'paid_at')::timestamptz,
    invoice->>'stripe_invoice_id', (invoice->>'related_invoice_id')::uuid
  ) RETURNING invoices.id INTO new_id;

  RETURN QUERY SELECT new_id, lpad(n::text, 10, '0'), true;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_invoice(jsonb) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_invoice(jsonb) TO service_role;
