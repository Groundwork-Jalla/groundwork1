-- Add gender field to profiles and capture it at sign-up via handle_new_user().
-- Allows Groundwork staff (e.g. customer support & onboarding) to address Homeowners
-- and contractors respectfully without guessing from names.
--
-- Run in: Supabase Dashboard > SQL Editor
BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender text;

DO $$
BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_gender_check
    CHECK (gender IS NULL OR gender IN ('male', 'female', 'prefer_not_to_say'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.profiles.gender IS
  'Self-reported gender from sign-up (male, female, prefer_not_to_say) so staff can address users respectfully.';

-- Rewritten from 102_contact_phone_capture.sql, adding whitelisted gender capture while
-- preserving the full name fallback chain, avatar, email mirror, and E.164 phone guard.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta       JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_name     TEXT;
  v_avatar   TEXT;
  v_phone    TEXT;
  v_gender   TEXT;
  v_given    TEXT := NULLIF(TRIM(meta->>'given_name'), '');
  v_family   TEXT := NULLIF(TRIM(meta->>'family_name'), '');
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(meta->>'full_name'), ''),
    NULLIF(TRIM(meta->>'name'), ''),
    NULLIF(TRIM(CONCAT_WS(' ', v_given, v_family)), ''),
    NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), '')
  );

  v_avatar := COALESCE(
    NULLIF(TRIM(meta->>'avatar_url'), ''),
    NULLIF(TRIM(meta->>'picture'), '')
  );

  v_phone := NULLIF(TRIM(meta->>'phone'), '');
  IF NOT public.is_e164(v_phone) THEN v_phone := NULL; END IF;

  v_gender := LOWER(NULLIF(TRIM(meta->>'gender'), ''));
  IF v_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
    v_gender := NULL;
  END IF;

  -- Tells guard_profile_email() this write is ours.
  PERFORM set_config('app.email_sync', 'on', true);

  INSERT INTO public.profiles (id, full_name, avatar_url, email, phone, gender)
  VALUES (NEW.id, v_name, v_avatar, NEW.email, v_phone, v_gender)
  ON CONFLICT (id) DO UPDATE
    SET email  = EXCLUDED.email,
        phone  = COALESCE(public.profiles.phone, EXCLUDED.phone),
        gender = COALESCE(public.profiles.gender, EXCLUDED.gender);

  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
