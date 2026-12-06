-- ============================================================================
-- ISKU XIDHKA BULSHADA — 005 Phone Uniqueness, Safe Phone Search & Idempotency
-- Safe, additive, non-destructive migration
-- ============================================================================

-- 1. Phone normalization helper mirroring application logic
CREATE OR REPLACE FUNCTION public.normalize_phone_number(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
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

-- 2. Trigger to keep profiles.phone_number normalized on every insert or update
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

-- 3. Normalize existing non-empty phone numbers safely and enforce uniqueness
-- Adds partial unique indexes on non-empty normalized phone numbers without
-- crashing if duplicate legacy rows exist, while preserving empty strings ('').
DO $$
BEGIN
  UPDATE public.profiles
  SET phone_number = public.normalize_phone_number(phone_number)
  WHERE phone_number <> '' AND phone_number IS DISTINCT FROM public.normalize_phone_number(phone_number);

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE public.normalize_phone_number(phone_number) <> ''
    GROUP BY public.normalize_phone_number(phone_number)
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_number_unique
      ON public.profiles (phone_number)
      WHERE phone_number <> '';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_normalized_unique
      ON public.profiles ((public.normalize_phone_number(phone_number)))
      WHERE public.normalize_phone_number(phone_number) <> '';
  ELSE
    RAISE WARNING 'Duplicate non-empty phone_number values detected in public.profiles; resolve duplicates before enforcing idx_profiles_phone_number_unique.';
  END IF;
END
$$;

-- 4. Update auth user signup trigger to persist normalized phone numbers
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

-- 5. Privacy-preserving indexed exact phone lookup RPC (returns exact normalized match only)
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

-- 5. Message client idempotency key to prevent duplicate message creation on retries
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS client_message_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_idempotency
  ON public.messages (conversation_id, sender_id, client_message_id)
  WHERE client_message_id IS NOT NULL;
