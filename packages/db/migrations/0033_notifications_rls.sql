-- Step 2.8: notifications and emails, SME events only.
-- Notifications are written only by triggers and by the daily reminder scan (service role).
-- Each person reads their own and can mark them read; nothing else. Emails are sent by the app
-- (Resend) for notifications that public.pending_notification_emails returns.

-- ── Access ───────────────────────────────────────────────────────────────────
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_active_member(organization_id, user_id));
--> statement-breakpoint
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_active_member(organization_id, user_id))
  WITH CHECK (user_id = (SELECT auth.uid()));
--> statement-breakpoint
REVOKE ALL ON public.notifications FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.notifications TO authenticated;
--> statement-breakpoint
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
--> statement-breakpoint
CREATE POLICY notification_settings_select ON public.notification_settings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
--> statement-breakpoint
CREATE POLICY notification_settings_insert ON public.notification_settings FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.is_active_member(organization_id, user_id));
--> statement-breakpoint
CREATE POLICY notification_settings_update ON public.notification_settings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.is_active_member(organization_id, user_id));
--> statement-breakpoint
REVOKE ALL ON public.notification_settings FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.notification_settings TO authenticated;
--> statement-breakpoint
GRANT UPDATE (email_mode, updated_at) ON public.notification_settings TO authenticated;
--> statement-breakpoint

-- ── Writing notifications ────────────────────────────────────────────────────
-- One notification per person and dedupe key; repeats are ignored.
CREATE FUNCTION private.notify(org uuid, member uuid, what public.notification_kind, facts jsonb, dedupe text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  n integer;
BEGIN
  IF member IS NULL OR NOT private.is_active_member(org, member) THEN
    RETURN 0;
  END IF;
  INSERT INTO public.notifications (organization_id, user_id, kind, payload, dedupe_key)
    VALUES (org, member, what, coalesce(facts, '{}'::jsonb), dedupe)
    ON CONFLICT (user_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
--> statement-breakpoint
-- To every active member with one of the roles, except `skip` (the person who did it).
CREATE FUNCTION private.notify_roles(org uuid, roles public.membership_role[], what public.notification_kind,
  facts jsonb, dedupe text, skip uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  m record;
  total integer := 0;
BEGIN
  FOR m IN
    SELECT user_id FROM public.memberships
    WHERE organization_id = org AND status = 'active' AND role = ANY (roles)
      AND user_id IS DISTINCT FROM skip
  LOOP
    total := total + private.notify(org, m.user_id, what, facts, dedupe);
  END LOOP;
  RETURN total;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.notify(uuid, uuid, public.notification_kind, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.notify_roles(uuid, public.membership_role[], public.notification_kind, jsonb, text, uuid) FROM PUBLIC;
--> statement-breakpoint

-- A shared link was opened: owners and admins hear about it once per link per day (Sofia time).
CREATE FUNCTION private.share_link_viewed_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l public.share_links;
  day text := to_char(NEW.viewed_at AT TIME ZONE 'Europe/Sofia', 'YYYY-MM-DD');
BEGIN
  SELECT * INTO l FROM public.share_links WHERE id = NEW.link_id;
  IF FOUND THEN
    PERFORM private.notify_roles(l.organization_id, '{owner,admin}', 'share_link_viewed',
      jsonb_build_object('linkId', l.id, 'label', l.label, 'reportId', l.report_id, 'day', day),
      'share_link_viewed:' || l.id || ':' || day);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER share_link_views_notify AFTER INSERT ON public.share_link_views
  FOR EACH ROW EXECUTE FUNCTION private.share_link_viewed_notify();
--> statement-breakpoint

-- A report was issued: the other owners and admins hear about it.
CREATE FUNCTION private.report_issued_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'issued' THEN
    PERFORM private.notify_roles(NEW.organization_id, '{owner,admin}', 'report_issued',
      jsonb_build_object('reportId', NEW.id, 'kind', NEW.kind, 'year', extract(year FROM NEW.period_from)::int,
        'version', NEW.version, 'verifyCode', NEW.verify_code),
      'report_issued:' || NEW.id, NEW.issued_by);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reports_issued_notify AFTER INSERT ON public.reports
  FOR EACH ROW EXECUTE FUNCTION private.report_issued_notify();
--> statement-breakpoint

-- ── Daily reminder scan ──────────────────────────────────────────────────────
-- Run once a day by the app's cron route with the service role. `at` is a parameter so tests can
-- move the clock. Returns the number of new notifications.
CREATE FUNCTION public.scan_notifications(at timestamptz DEFAULT now())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := (at AT TIME ZONE 'Europe/Sofia')::date;
  total integer := 0;
  r record;
BEGIN
  -- Passports that run out within 30 days, unless a newer one for the same year is valid longer.
  FOR r IN
    SELECT p.* FROM public.reports p
    WHERE p.kind = 'esg_passport' AND p.status = 'issued'
      AND p.valid_until BETWEEN today AND today + 30
      AND NOT EXISTS (
        SELECT 1 FROM public.reports q
        WHERE q.organization_id = p.organization_id AND q.kind = p.kind AND q.status = 'issued'
          AND q.valid_until > p.valid_until)
  LOOP
    total := total + private.notify_roles(r.organization_id, '{owner,admin}', 'passport_expiring',
      jsonb_build_object('reportId', r.id, 'year', extract(year FROM r.period_from)::int,
        'validUntil', r.valid_until, 'days', r.valid_until - today),
      'passport_expiring:' || r.id);
  END LOOP;

  -- Passports that ran out in the last 7 days (older ones are not announced late).
  FOR r IN
    SELECT p.* FROM public.reports p
    WHERE p.kind = 'esg_passport' AND p.status = 'issued'
      AND p.valid_until < today AND p.valid_until >= today - 7
      AND NOT EXISTS (
        SELECT 1 FROM public.reports q
        WHERE q.organization_id = p.organization_id AND q.kind = p.kind AND q.status = 'issued'
          AND q.valid_until > p.valid_until)
  LOOP
    total := total + private.notify_roles(r.organization_id, '{owner,admin}', 'passport_expired',
      jsonb_build_object('reportId', r.id, 'year', extract(year FROM r.period_from)::int,
        'validUntil', r.valid_until),
      'passport_expired:' || r.id);
  END LOOP;

  -- Trials that end within 3 days: owners decide on a plan.
  FOR r IN
    SELECT s.* FROM public.subscriptions s
    WHERE s.plan = 'trial' AND s.status = 'trialing'
      AND s.trial_ends_at > at AND s.trial_ends_at <= at + interval '3 days'
  LOOP
    total := total + private.notify_roles(r.organization_id, '{owner}', 'trial_ending',
      jsonb_build_object('endsAt', r.trial_ends_at),
      'trial_ending:' || r.organization_id || ':' || (r.trial_ends_at AT TIME ZONE 'Europe/Sofia')::date);
  END LOOP;

  -- Plan actions due within 7 days, then overdue: to the action's owner, else owners and admins.
  FOR r IN
    SELECT a.*, (a.due_date < today) AS overdue FROM public.plan_actions a
    WHERE a.status IN ('planned', 'in_progress') AND a.due_date IS NOT NULL
      AND a.due_date <= today + 7 AND a.due_date >= today - 30
  LOOP
    IF r.owner_user_id IS NOT NULL AND private.is_active_member(r.organization_id, r.owner_user_id) THEN
      total := total + private.notify(r.organization_id, r.owner_user_id,
        CASE WHEN r.overdue THEN 'action_overdue' ELSE 'action_due' END::public.notification_kind,
        jsonb_build_object('actionId', r.id, 'title', r.title, 'libraryKey', r.library_key, 'dueDate', r.due_date),
        CASE WHEN r.overdue THEN 'action_overdue:' ELSE 'action_due:' END || r.id || ':' || r.due_date);
    ELSE
      total := total + private.notify_roles(r.organization_id, '{owner,admin}',
        CASE WHEN r.overdue THEN 'action_overdue' ELSE 'action_due' END::public.notification_kind,
        jsonb_build_object('actionId', r.id, 'title', r.title, 'libraryKey', r.library_key, 'dueDate', r.due_date),
        CASE WHEN r.overdue THEN 'action_overdue:' ELSE 'action_due:' END || r.id || ':' || r.due_date);
    END IF;
  END LOOP;

  -- SMEs that have imported before but nothing in 45 days: at most once a month.
  FOR r IN
    SELECT i.organization_id, max(i.created_at) AS last_at FROM public.imports i
    JOIN public.organizations o ON o.id = i.organization_id AND o.type = 'sme'
    GROUP BY i.organization_id
    HAVING max(i.created_at) < at - interval '45 days'
  LOOP
    total := total + private.notify_roles(r.organization_id, '{owner,admin,operator}', 'data_stale',
      jsonb_build_object('lastImportAt', r.last_at),
      'data_stale:' || r.organization_id || ':' || to_char(today, 'YYYY-MM'));
  END LOOP;

  RETURN total;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.scan_notifications(timestamptz) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.scan_notifications(timestamptz) TO service_role;
--> statement-breakpoint

-- ── Emails ───────────────────────────────────────────────────────────────────
-- Notifications waiting for an email in the given mode ('instant' or 'daily'), with the
-- recipient's address and language. Instant emails older than 3 days are left out (no backlog
-- floods after an outage); digests cover the last 24 hours.
CREATE FUNCTION public.pending_notification_emails(mode public.email_mode, at timestamptz DEFAULT now())
RETURNS TABLE (
  id uuid, user_id uuid, email text, locale public.locale, organization_id uuid,
  organization_name text, kind public.notification_kind, payload jsonb, created_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.id, n.user_id, u.email::text, coalesce(p.locale, 'bg'), n.organization_id, o.legal_name,
         n.kind, n.payload, n.created_at
  FROM public.notifications n
  JOIN auth.users u ON u.id = n.user_id
  JOIN public.organizations o ON o.id = n.organization_id
  LEFT JOIN public.profiles p ON p.id = n.user_id
  LEFT JOIN public.notification_settings s ON s.user_id = n.user_id AND s.organization_id = n.organization_id
  WHERE n.emailed_at IS NULL AND n.read_at IS NULL
    AND coalesce(s.email_mode, 'instant') = mode
    AND n.created_at > at - CASE WHEN mode = 'daily' THEN interval '24 hours' ELSE interval '3 days' END
    AND u.email IS NOT NULL
    AND private.is_active_member(n.organization_id, n.user_id)
  ORDER BY n.user_id, n.created_at
  LIMIT 1000;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.pending_notification_emails(public.email_mode, timestamptz) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.pending_notification_emails(public.email_mode, timestamptz) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.mark_notifications_emailed(ids uuid[], result text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  n integer;
BEGIN
  IF result NOT IN ('sent', 'skipped', 'failed') THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  UPDATE public.notifications SET emailed_at = now(), email_status = result
    WHERE id = ANY (ids) AND emailed_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.mark_notifications_emailed(uuid[], text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.mark_notifications_emailed(uuid[], text) TO service_role;
--> statement-breakpoint

-- Members turn off notifications for themselves, not for others: settings rows of people who
-- leave are cleaned up with their membership.
CREATE FUNCTION private.memberships_cleanup_settings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.notification_settings WHERE user_id = OLD.user_id AND organization_id = OLD.organization_id;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER memberships_cleanup_notification_settings AFTER DELETE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.memberships_cleanup_settings();
