-- Invitations: row-level security, create/accept functions, and automatic profiles for new users.

-- Owners and admins see and revoke their organisation's invitations. Nobody inserts directly:
-- invitations are created through public.create_invitation(), which returns the raw token once.
CREATE POLICY invitations_select ON public.invitations FOR SELECT TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
CREATE POLICY invitations_update ON public.invitations FOR UPDATE TO authenticated
  USING (private.has_role(organization_id, '{owner,admin}'))
  WITH CHECK (private.has_role(organization_id, '{owner,admin}'));
--> statement-breakpoint
CREATE TRIGGER invitations_updated_at BEFORE UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
--> statement-breakpoint

CREATE FUNCTION private.hash_token(token text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(token, 'UTF8')), 'hex');
$$;
--> statement-breakpoint

-- Creates an invitation and returns its secret token (shown once, in the invite link).
-- Any earlier pending invitation for the same email and organisation is revoked.
CREATE FUNCTION public.create_invitation(org uuid, invitee_email text, invitee_role public.membership_role)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  clean_email text := lower(trim(invitee_email));
  token text;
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

-- What the invite page shows before the person signs in. Needs the secret token.
CREATE FUNCTION public.get_invitation(token text)
RETURNS TABLE (organization_name text, role public.membership_role, email text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o.legal_name, i.role, i.email,
    CASE
      WHEN i.accepted_at IS NOT NULL THEN 'accepted'
      WHEN i.revoked_at IS NOT NULL THEN 'revoked'
      WHEN i.expires_at <= now() THEN 'expired'
      ELSE 'pending'
    END
  FROM public.invitations i JOIN public.organizations o ON o.id = i.organization_id
  WHERE i.token_hash = private.hash_token(token);
$$;
--> statement-breakpoint

-- Accepts an invitation for the signed-in user. The user's email must match the invitation.
CREATE FUNCTION public.accept_invitation(token text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  user_email text := lower((SELECT auth.jwt()) ->> 'email');
  inv public.invitations%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO inv FROM public.invitations WHERE token_hash = private.hash_token(token) FOR UPDATE;
  IF NOT FOUND OR inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'invitation_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  IF inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'invitation_already_used' USING ERRCODE = 'check_violation';
  END IF;
  IF inv.expires_at <= now() THEN
    RAISE EXCEPTION 'invitation_expired' USING ERRCODE = 'check_violation';
  END IF;
  IF user_email IS DISTINCT FROM inv.email THEN
    RAISE EXCEPTION 'invitation_email_mismatch' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- An existing membership is kept as it is, so accepting never downgrades anyone.
  INSERT INTO public.memberships (organization_id, user_id, role, status)
    VALUES (inv.organization_id, uid, inv.role, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;
  UPDATE public.invitations SET accepted_at = now(), accepted_by = uid WHERE id = inv.id;
  RETURN inv.organization_id;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION private.hash_token(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.create_invitation(uuid, text, public.membership_role) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.accept_invitation(text) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.get_invitation(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.create_invitation(uuid, text, public.membership_role) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.accept_invitation(text) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.get_invitation(text) TO anon, authenticated;
--> statement-breakpoint

-- Every new sign-up gets a profile, filled from what the sign-up form or Google provided.
CREATE FUNCTION private.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  meta jsonb := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  INSERT INTO public.profiles (id, full_name, locale)
  VALUES (
    NEW.id,
    coalesce(meta ->> 'full_name', meta ->> 'name'),
    CASE WHEN meta ->> 'locale' IN ('bg', 'en') THEN (meta ->> 'locale')::public.locale ELSE 'bg' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();
