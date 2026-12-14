-- Share links (step 2.5): an SME sends its ESG Passport to anyone by link. The person who opens
-- the link needs no account. Owners and admins create and revoke links; the plan must include
-- share links (trial and Growth). Opening a link is never blocked by billing: a link that was
-- sent keeps working until it expires or is revoked.

-- ── Plan check ───────────────────────────────────────────────────────────────
-- Keep in step with packages/billing/src/plans.ts (LIMITS[plan].features.shareLinks).
CREATE FUNCTION private.share_links_allowed(org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_paid_access(org) AND EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.organization_id = org AND s.plan IN ('trial', 'growth')
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.share_links_allowed(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.share_links_allowed(uuid) TO authenticated;
--> statement-breakpoint

-- ── Filled in and checked on insert ──────────────────────────────────────────
CREATE FUNCTION private.share_links_prepare() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.reports;
BEGIN
  SELECT * INTO r FROM public.reports WHERE id = NEW.report_id;
  -- Only a valid ESG Passport of the same company: issued (not replaced or revoked) and in date.
  IF NOT FOUND OR r.organization_id <> NEW.organization_id OR r.kind <> 'esg_passport'
     OR r.status <> 'issued' OR r.valid_until < current_date THEN
    RAISE EXCEPTION 'report_not_shareable' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.expires_at <= now() THEN
    RAISE EXCEPTION 'share_expiry_invalid' USING ERRCODE = 'check_violation';
  END IF;
  -- A link never outlives the passport it shows.
  NEW.expires_at := least(NEW.expires_at, (r.valid_until + 1)::timestamp AT TIME ZONE 'Europe/Sofia');
  -- 244 random bits from Postgres' secure generator (as for invitations).
  NEW.token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  NEW.label := btrim(NEW.label);
  NEW.revoked_at := NULL;
  NEW.revoked_by := NULL;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER share_links_prepare BEFORE INSERT ON public.share_links
  FOR EACH ROW EXECUTE FUNCTION private.share_links_prepare();
--> statement-breakpoint

-- ── Who sees and creates links ───────────────────────────────────────────────
CREATE POLICY share_links_select ON public.share_links FOR SELECT TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
CREATE POLICY share_links_insert ON public.share_links FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role(organization_id, '{owner,admin}')
    AND private.share_links_allowed(organization_id)
    AND created_by = (SELECT auth.uid())
  );
--> statement-breakpoint
-- No UPDATE or DELETE policy: a link is only revoked, through revoke_share_link().
GRANT SELECT, INSERT ON public.share_links TO authenticated;
--> statement-breakpoint
CREATE POLICY share_link_views_select ON public.share_link_views FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.share_links l
    WHERE l.id = link_id AND private.has_role(l.organization_id, '{owner,admin}')
  ));
--> statement-breakpoint
GRANT SELECT ON public.share_link_views TO authenticated;
--> statement-breakpoint

-- ── Revoke ───────────────────────────────────────────────────────────────────
CREATE FUNCTION public.revoke_share_link(link uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l public.share_links;
BEGIN
  SELECT * INTO l FROM public.share_links WHERE id = link FOR UPDATE;
  IF NOT FOUND OR NOT private.has_role(l.organization_id, '{owner,admin}') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF l.revoked_at IS NULL THEN
    UPDATE public.share_links SET revoked_at = now(), revoked_by = (SELECT auth.uid())
      WHERE id = link;
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.revoke_share_link(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.revoke_share_link(uuid) TO authenticated;
--> statement-breakpoint

-- ── Opening a link (anyone with the link) ────────────────────────────────────
-- Returns NULL for an unknown link; {"state": "revoked" | "expired"} for a closed one, without
-- any company data; otherwise the passport summary, and the view is counted.
CREATE FUNCTION public.open_share_link(token text, ip_hash text DEFAULT NULL, ua_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l public.share_links;
  r public.reports;
  newest text;
BEGIN
  IF length(open_share_link.token) <> 64 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO l FROM public.share_links s WHERE s.token = open_share_link.token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF l.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('state', 'revoked');
  END IF;
  IF l.expires_at <= now() THEN
    RETURN jsonb_build_object('state', 'expired');
  END IF;
  SELECT * INTO r FROM public.reports WHERE id = l.report_id;
  INSERT INTO public.share_link_views (link_id, ip_hash, user_agent_hash)
    VALUES (l.id, left(ip_hash, 64), left(ua_hash, 64));
  IF r.status = 'superseded' THEN
    SELECT verify_code INTO newest FROM public.reports
      WHERE organization_id = r.organization_id AND kind = r.kind
        AND period_from = r.period_from AND status = 'issued'
      ORDER BY version DESC LIMIT 1;
  END IF;
  RETURN jsonb_build_object(
    'state', 'open',
    'expires_at', l.expires_at,
    'report_status', CASE WHEN r.status = 'issued' AND r.valid_until < current_date THEN 'expired'
                          ELSE r.status::text END,
    'verify_code', r.verify_code,
    'newer_code', newest,
    'version', r.version,
    'locale', r.locale,
    'legal_name', r.snapshot->'company'->>'legalName',
    'eik', r.snapshot->'company'->>'eik',
    'period_from', r.period_from,
    'period_to', r.period_to,
    'totals', r.snapshot->'totals',
    'intensity', r.snapshot->'intensity',
    'issued_at', r.issued_at,
    'valid_until', r.valid_until,
    'revoked_at', r.revoked_at,
    'snapshot_hash', r.snapshot_hash
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.open_share_link(text, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.open_share_link(text, text, text) TO anon, authenticated;
--> statement-breakpoint

-- The stored passport behind an open link, for printing the PDF. Nothing for a closed link or a
-- revoked passport. Not counted as a view (the page that offers the download already was).
CREATE FUNCTION public.share_link_report(token text)
RETURNS TABLE (id uuid, period_from date, period_to date, locale public.locale, version integer,
               status public.report_status, verify_code text, issued_at timestamptz,
               valid_until date, revoked_at timestamptz, revoke_reason text, snapshot_hash text,
               snapshot jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.id, r.period_from, r.period_to, r.locale, r.version, r.status, r.verify_code,
         r.issued_at, r.valid_until, r.revoked_at, r.revoke_reason, r.snapshot_hash, r.snapshot
  FROM public.share_links l
  JOIN public.reports r ON r.id = l.report_id
  WHERE l.token = share_link_report.token AND length(share_link_report.token) = 64
    AND l.revoked_at IS NULL AND l.expires_at > now()
    AND r.kind = 'esg_passport' AND r.status <> 'revoked';
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.share_link_report(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.share_link_report(text) TO anon, authenticated;
