-- ============================================================================
-- ISKU XIDHKA BULSHADA — 006 Enforce Unique Normalized Non-Empty Phone Index
-- Safe, non-destructive migration: checks and reports duplicates before indexing
-- ============================================================================

-- 1. Ensure immutable phone normalization function matches application logic
CREATE OR REPLACE FUNCTION public.normalize_phone_number(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  cleaned TEXT;
  digits TEXT;
BEGIN
  IF raw_phone IS NULL OR btrim(raw_phone) = '' THEN
    RETURN '';
  END IF;

  cleaned := regexp_replace(btrim(raw_phone), '[\s\-().]+', '', 'g');
  IF cleaned LIKE '00%' THEN
    cleaned := '+' || substr(cleaned, 3);
  END IF;

  IF cleaned LIKE '+%' THEN
    digits := regexp_replace(substr(cleaned, 2), '\D', '', 'g');
    IF digits = '' THEN
      RETURN '';
    END IF;
    RETURN '+' || digits;
  END IF;

  digits := regexp_replace(cleaned, '\D', '', 'g');
  IF digits = '' THEN
    RETURN '';
  END IF;
  IF digits LIKE '0%' THEN
    RETURN digits;
  END IF;
  RETURN '+' || digits;
END;
$$;

-- 2. Check existing rows for normalized non-empty phone duplicates without deleting any user data.
--    If any duplicates exist, report each duplicate group via RAISE WARNING and skip creating
--    the unique index until resolved manually.
DO $$
DECLARE
  dup RECORD;
  duplicate_groups INTEGER := 0;
BEGIN
  FOR dup IN
    SELECT
      public.normalize_phone_number(phone_number) AS normalized_phone,
      COUNT(*) AS row_count,
      string_agg(id::text, ', ' ORDER BY created_at ASC) AS profile_ids
    FROM public.profiles
    WHERE public.normalize_phone_number(phone_number) <> ''
    GROUP BY public.normalize_phone_number(phone_number)
    HAVING COUNT(*) > 1
  LOOP
    duplicate_groups := duplicate_groups + 1;
    RAISE WARNING 'Duplicate normalized phone_number detected (% rows for %): profile IDs [%]',
      dup.row_count, dup.normalized_phone, dup.profile_ids;
  END LOOP;

  IF duplicate_groups > 0 THEN
    RAISE WARNING 'Skipped creating idx_profiles_phone_number_unique because % duplicate phone_number group(s) exist in public.profiles. No rows were deleted.',
      duplicate_groups;
    RETURN;
  END IF;

  -- Safe to normalize whitespace-only and unformatted phone numbers in place
  UPDATE public.profiles
  SET phone_number = public.normalize_phone_number(phone_number)
  WHERE phone_number IS DISTINCT FROM public.normalize_phone_number(phone_number);

  -- Enforce unique non-empty normalized phone numbers (B-tree index also accelerates exact lookups)
  CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_number_unique
    ON public.profiles (phone_number)
    WHERE phone_number <> '';

  CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_normalized_unique
    ON public.profiles ((public.normalize_phone_number(phone_number)))
    WHERE public.normalize_phone_number(phone_number) <> '';
END
$$;

-- 3. Ensure BEFORE INSERT OR UPDATE trigger consistently normalizes phone_number before save
CREATE OR REPLACE FUNCTION public.normalize_profile_phone()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.phone_number IS NOT NULL THEN
    NEW.phone_number := public.normalize_phone_number(NEW.phone_number);
  ELSE
    NEW.phone_number := '';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_normalize_phone ON public.profiles;
CREATE TRIGGER trg_profiles_normalize_phone
  BEFORE INSERT OR UPDATE OF phone_number ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.normalize_profile_phone();

-- 4. Ensure auth signup trigger stores normalized phone numbers consistently
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  generated_username TEXT;
  normalized_phone TEXT;
BEGIN
  generated_username := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'username'), ''),
    'user_' || substr(replace(NEW.id::text, '-', ''), 1, 10)
  );
  normalized_phone := public.normalize_phone_number(COALESCE(NEW.raw_user_meta_data ->> 'phone_number', ''));

  INSERT INTO public.profiles (
    id,
    email,
    username,
    full_name,
    phone_number,
    email_verified
  ) VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    generated_username,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), generated_username),
    normalized_phone,
    NEW.email_confirmed_at IS NOT NULL
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 5. Ensure privacy-safe indexed phone lookup RPC uses exact normalized phone_number match
CREATE OR REPLACE FUNCTION public.find_user_by_phone(phone_query TEXT)
RETURNS TABLE (
  id UUID,
  username TEXT,
  full_name TEXT,
  phone_number TEXT,
  avatar_url TEXT,
  bio TEXT,
  is_online BOOLEAN,
  last_seen_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  normalized := public.normalize_phone_number(phone_query);
  IF normalized !~ '^\+[1-9][0-9]{6,14}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.full_name,
    p.phone_number,
    CASE WHEN p.profile_photo_visibility = 'nobody' THEN NULL ELSE p.avatar_url END AS avatar_url,
    p.bio,
    CASE WHEN p.last_seen_visibility = 'nobody' THEN FALSE ELSE p.is_online END AS is_online,
    CASE WHEN p.last_seen_visibility = 'nobody' THEN NULL ELSE p.last_seen_at END AS last_seen_at
  FROM public.profiles p
  WHERE p.id <> auth.uid()
    AND p.phone_number = normalized
    AND NOT public.is_blocked_between(auth.uid(), p.id)
  LIMIT 1;
END;
$$;

-- 6. Restrict the phone lookup RPC to signed-in app users only.
-- SECURITY DEFINER bypasses table RLS, so EXECUTE must not remain granted to PUBLIC/anon.
REVOKE ALL ON FUNCTION public.find_user_by_phone(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.find_user_by_phone(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.find_user_by_phone(TEXT) TO authenticated;
