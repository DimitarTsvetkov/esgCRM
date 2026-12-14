-- Step 2.11: records of legal acceptance, and feedback.
-- * legal_acceptances: written only by the sign-up trigger (terms and privacy, from the sign-up
--   form) and by accept_legal(). Users read their own; owners and admins read their company's DPA.
--   Append-only: a new version is a new row.
-- * feedback: members send it for their company (or without one); our support team reads it.

CREATE POLICY legal_acceptances_select ON public.legal_acceptances FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR (organization_id IS NOT NULL AND private.has_role_read(organization_id, '{owner,admin}')));
--> statement-breakpoint
REVOKE ALL ON public.legal_acceptances FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.legal_acceptances TO authenticated;
--> statement-breakpoint
CREATE FUNCTION private.legal_acceptances_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'legal_acceptances_are_append_only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER legal_acceptances_guard BEFORE UPDATE OR DELETE ON public.legal_acceptances
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION private.legal_acceptances_guard();
--> statement-breakpoint

-- The sign-up form sends the versions of the terms and privacy notice the person accepted.
CREATE FUNCTION private.record_signup_acceptance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  meta jsonb := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  IF meta->>'terms_version' ~ '^[0-9a-z.-]{1,40}$' THEN
    INSERT INTO public.legal_acceptances (user_id, document, version)
      VALUES (NEW.id, 'terms', meta->>'terms_version');
  END IF;
  IF meta->>'privacy_version' ~ '^[0-9a-z.-]{1,40}$' THEN
    INSERT INTO public.legal_acceptances (user_id, document, version)
      VALUES (NEW.id, 'privacy', meta->>'privacy_version');
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_created_legal AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.record_signup_acceptance();
--> statement-breakpoint

-- Accepting documents later (Google or magic-link sign-ups, new versions, the DPA for a company).
-- The DPA is accepted for an organisation by its owner or admin.
CREATE FUNCTION public.accept_legal(documents public.legal_document[], versions text[],
  org uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  i integer;
  n integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF documents IS NULL OR versions IS NULL OR cardinality(documents) <> cardinality(versions)
     OR cardinality(documents) = 0 THEN
    RAISE EXCEPTION 'invalid_action';
  END IF;
  FOR i IN 1 .. cardinality(documents) LOOP
    IF versions[i] IS NULL OR versions[i] !~ '^[0-9a-z.-]{1,40}$' THEN
      RAISE EXCEPTION 'invalid_action';
    END IF;
    IF documents[i] = 'dpa' THEN
      IF org IS NULL OR NOT private.has_role_read(org, '{owner,admin}') THEN
        RAISE EXCEPTION 'not_allowed';
      END IF;
      INSERT INTO public.legal_acceptances (user_id, organization_id, document, version)
        VALUES ((SELECT auth.uid()), org, 'dpa', versions[i]);
    ELSE
      INSERT INTO public.legal_acceptances (user_id, document, version)
        VALUES ((SELECT auth.uid()), documents[i], versions[i]);
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.accept_legal(public.legal_document[], text[], uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.accept_legal(public.legal_document[], text[], uuid) TO authenticated;
--> statement-breakpoint

-- ── Feedback ─────────────────────────────────────────────────────────────────
CREATE POLICY feedback_insert ON public.feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND handled_at IS NULL
    AND (organization_id IS NULL OR EXISTS (SELECT 1 FROM public.memberships m
      WHERE m.organization_id = feedback.organization_id
        AND m.user_id = (SELECT auth.uid()) AND m.status = 'active')));
--> statement-breakpoint
CREATE POLICY feedback_select ON public.feedback FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR private.is_staff('{platform_owner,platform_admin,support_agent,support_readonly}'));
--> statement-breakpoint
CREATE POLICY feedback_update ON public.feedback FOR UPDATE TO authenticated
  USING (private.is_staff('{platform_owner,platform_admin,support_agent}'))
  WITH CHECK (private.is_staff('{platform_owner,platform_admin,support_agent}'));
--> statement-breakpoint
REVOKE ALL ON public.feedback FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.feedback TO authenticated;
--> statement-breakpoint
GRANT INSERT (organization_id, user_id, kind, message, page, rating) ON public.feedback TO authenticated;
--> statement-breakpoint
GRANT UPDATE (handled_at) ON public.feedback TO authenticated;
--> statement-breakpoint

-- Staff read feedback with the sender's name, e-mail and company, so they can answer.
CREATE FUNCTION public.staff_feedback(only_open boolean DEFAULT true, max_rows integer DEFAULT 200)
RETURNS TABLE (id uuid, created_at timestamptz, kind public.feedback_kind, message text, page text,
  rating smallint, handled_at timestamptz, person text, email text, organization_id uuid,
  organization text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent,support_readonly}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN QUERY
    SELECT f.id, f.created_at, f.kind, f.message, f.page, f.rating, f.handled_at,
      private.person_name(f.user_id), u.email::text, f.organization_id, o.legal_name
    FROM public.feedback f
    LEFT JOIN auth.users u ON u.id = f.user_id
    LEFT JOIN public.organizations o ON o.id = f.organization_id
    WHERE NOT coalesce(only_open, true) OR f.handled_at IS NULL
    ORDER BY f.created_at DESC
    LIMIT least(greatest(coalesce(max_rows, 200), 1), 1000);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_feedback(boolean, integer) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_feedback(boolean, integer) TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.staff_set_feedback_handled(feedback_id uuid, handled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  org uuid;
BEGIN
  IF NOT private.is_staff('{platform_owner,platform_admin,support_agent}') THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  UPDATE public.feedback SET handled_at = CASE WHEN handled THEN now() END
    WHERE id = feedback_id RETURNING organization_id INTO org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  PERFORM private.staff_log(CASE WHEN handled THEN 'feedback.handled' ELSE 'feedback.reopened' END,
    org, jsonb_build_object('feedbackId', feedback_id));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.staff_set_feedback_handled(uuid, boolean) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.staff_set_feedback_handled(uuid, boolean) TO authenticated;
