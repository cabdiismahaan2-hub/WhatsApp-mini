-- ============================================================================
-- ISKU XIDHKA BULSHADA — 004 Security Hardening, Storage Completion & Realtime
-- Safe, incremental migration (non-destructive)
-- ============================================================================

-- 1. Helper functions for strict role & UUID validation
CREATE OR REPLACE FUNCTION public.get_member_role(conv_id UUID, uid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.conversation_members
  WHERE conversation_id = conv_id AND user_id = uid
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_owner(conv_id UUID, uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = conv_id AND user_id = uid AND role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.safe_uuid_prefix(object_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, storage
AS $$
DECLARE
  first_seg TEXT;
BEGIN
  first_seg := (storage.foldername(object_name))[1];
  IF first_seg IS NULL OR first_seg !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN first_seg::uuid;
END;
$$;

-- 2. Prevent self-role escalation and owner tampering via trigger (defense in depth)
CREATE OR REPLACE FUNCTION public.guard_conversation_member_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role TEXT;
BEGIN
  -- Allow server/service_role operations
  IF auth.role() = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Users may update their own archive/mute flags, NEVER their own role or membership keys
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot reassign conversation membership user_id';
    END IF;
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
      RAISE EXCEPTION 'Cannot move conversation membership across conversations';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      caller_role := public.get_member_role(OLD.conversation_id, auth.uid());
      IF caller_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Only group administrators can modify member roles';
      END IF;
      IF OLD.user_id = auth.uid() THEN
        RAISE EXCEPTION 'Users cannot modify their own role';
      END IF;
      IF OLD.role = 'owner' OR NEW.role = 'owner' THEN
        RAISE EXCEPTION 'Owner role cannot be reassigned directly';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_conversation_member_changes ON public.conversation_members;
CREATE TRIGGER trg_guard_conversation_member_changes
  BEFORE UPDATE ON public.conversation_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_member_changes();

-- 3. Protect system-managed profile fields from direct client tampering
CREATE OR REPLACE FUNCTION public.protect_profile_system_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated' AND auth.uid() IS NOT NULL THEN
    NEW.email_verified := OLD.email_verified;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_system_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_system_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_system_columns();

-- 4. Replace permissive conversation_members RLS policies with strict policies
DROP POLICY IF EXISTS "Admins or conversation creator can add members" ON public.conversation_members;
DROP POLICY IF EXISTS "Users can update own membership flags or admins can manage roles" ON public.conversation_members;
DROP POLICY IF EXISTS "Users can leave or admins can remove members" ON public.conversation_members;

CREATE POLICY "Authorized creators or group admins can add members"
  ON public.conversation_members FOR INSERT
  TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = auth.uid() AND ub.blocked_id = user_id)
         OR (ub.blocker_id = user_id AND ub.blocked_id = auth.uid())
    )
    AND (
      -- Group admins adding a new regular member to a group conversation
      (
        public.is_conversation_admin(conversation_id, auth.uid())
        AND role = 'member'
        AND EXISTS (
          SELECT 1 FROM public.conversations c
          WHERE c.id = conversation_id AND c.type = 'group'
        )
      )
      OR
      -- Conversation creator adding initial members
      (
        EXISTS (
          SELECT 1 FROM public.conversations c
          WHERE c.id = conversation_id
            AND c.created_by = auth.uid()
            AND (
              (c.type = 'group' AND ((user_id = auth.uid() AND role = 'owner') OR (user_id <> auth.uid() AND role = 'member')))
              OR (c.type = 'direct' AND role = 'member')
            )
        )
      )
    )
  );

CREATE POLICY "Members update own flags without role change or admins manage non-owner roles"
  ON public.conversation_members FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (public.is_conversation_admin(conversation_id, auth.uid()) AND role <> 'owner')
  )
  WITH CHECK (
    (
      user_id = auth.uid()
      AND role = public.get_member_role(conversation_id, auth.uid())
    )
    OR (
      public.is_conversation_admin(conversation_id, auth.uid())
      AND user_id <> auth.uid()
      AND role IN ('admin', 'member')
    )
  );

CREATE POLICY "Non-owner members can leave or admins can remove non-owner members"
  ON public.conversation_members FOR DELETE
  TO authenticated
  USING (
    (user_id = auth.uid() AND role <> 'owner')
    OR (public.is_conversation_admin(conversation_id, auth.uid()) AND role <> 'owner')
  );

-- 5. Tighten messages INSERT policy against blocks and cross-conversation reply injection
DROP POLICY IF EXISTS "Members can insert messages respecting admin-only rule" ON public.messages;
CREATE POLICY "Members can insert messages respecting blocks, replies, and admin-only rule"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id, auth.uid())
    AND (
      reply_to_message_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.messages rm
        WHERE rm.id = reply_to_message_id AND rm.conversation_id = conversation_id
      )
    )
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = conversation_id AND c.type = 'direct'
      )
      OR NOT EXISTS (
        SELECT 1 FROM public.conversation_members cm
        WHERE cm.conversation_id = conversation_id
          AND cm.user_id <> auth.uid()
          AND public.is_blocked_between(auth.uid(), cm.user_id)
      )
    )
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = conversation_id AND c.type = 'group' AND c.only_admins_can_send = TRUE
      )
      OR public.is_conversation_admin(conversation_id, auth.uid())
    )
  );

-- 6. Safe RPC for joining a group strictly as 'member' via invite code
CREATE OR REPLACE FUNCTION public.join_group_by_invite(invite TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_conv_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF invite IS NULL OR btrim(invite) = '' THEN
    RAISE EXCEPTION 'Invalid group invite link';
  END IF;

  SELECT id INTO target_conv_id
  FROM public.conversations
  WHERE type = 'group' AND invite_code = invite
  LIMIT 1;

  IF target_conv_id IS NULL THEN
    RAISE EXCEPTION 'Invalid group invite link';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.conversation_members cm
    WHERE cm.conversation_id = target_conv_id
      AND public.is_blocked_between(auth.uid(), cm.user_id)
  ) THEN
    RAISE EXCEPTION 'Cannot join this group due to block settings';
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (target_conv_id, auth.uid(), 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN target_conv_id;
END;
$$;

-- 7. Harden Storage Policies (add group-avatars and safe UUID folder checks)
DROP POLICY IF EXISTS "Conversation members can upload chat media and voice notes" ON storage.objects;
DROP POLICY IF EXISTS "Conversation members can access chat media and voice notes" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can view non-blocked status media" ON storage.objects;

CREATE POLICY "Conversation members can upload chat media and voice notes"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('chat-media', 'voice-notes')
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND public.is_conversation_member(public.safe_uuid_prefix(name), auth.uid())
  );

CREATE POLICY "Conversation members can access chat media and voice notes"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('chat-media', 'voice-notes')
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND public.is_conversation_member(public.safe_uuid_prefix(name), auth.uid())
  );

CREATE POLICY "Group admins can upload group avatars"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'group-avatars'
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND public.is_conversation_admin(public.safe_uuid_prefix(name), auth.uid())
  );

CREATE POLICY "Group admins can update or delete group avatars"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'group-avatars'
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND public.is_conversation_admin(public.safe_uuid_prefix(name), auth.uid())
  );

CREATE POLICY "Conversation members can view group avatars"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'group-avatars'
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND public.is_conversation_member(public.safe_uuid_prefix(name), auth.uid())
  );

CREATE POLICY "Users can delete own avatar or status media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('avatars', 'status-media')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Authenticated users can view non-blocked status media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'status-media'
    AND public.safe_uuid_prefix(name) IS NOT NULL
    AND NOT public.is_blocked_between(auth.uid(), public.safe_uuid_prefix(name))
  );

-- 8. Configure Supabase Realtime publication safely
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'messages',
      'message_receipts',
      'message_reactions',
      'conversations',
      'conversation_members',
      'calls',
      'notifications',
      'user_status'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END
$$;
