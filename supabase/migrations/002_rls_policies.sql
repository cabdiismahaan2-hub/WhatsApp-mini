-- ============================================================================
-- ISKU XIDHKA BULSHADA — 002 Row Level Security Policies
-- ============================================================================

-- Security Helper Functions (SECURITY DEFINER to avoid recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.is_conversation_member(conv_id UUID, uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = conv_id AND user_id = uid
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_admin(conv_id UUID, uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = conv_id AND user_id = uid AND role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_blocked_between(user_a UUID, user_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = user_a AND blocked_id = user_b)
       OR (blocker_id = user_b AND blocked_id = user_a)
  );
$$;

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abuse_reports ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Authenticated users can read non-blocked profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (NOT public.is_blocked_between(auth.uid(), id) OR id = auth.uid());

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- CONVERSATIONS
CREATE POLICY "Members can read conversations"
  ON public.conversations FOR SELECT
  TO authenticated
  USING (public.is_conversation_member(id, auth.uid()));

CREATE POLICY "Authenticated users can create conversations"
  ON public.conversations FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "Admins or creators can update group conversations"
  ON public.conversations FOR UPDATE
  TO authenticated
  USING (
    public.is_conversation_admin(id, auth.uid())
    OR (type = 'group' AND NOT only_admins_can_edit_info AND public.is_conversation_member(id, auth.uid()))
  );

-- CONVERSATION MEMBERS
CREATE POLICY "Members can view members of their conversations"
  ON public.conversation_members FOR SELECT
  TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "Admins or conversation creator can add members"
  ON public.conversation_members FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_conversation_admin(conversation_id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND c.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can update own membership flags or admins can manage roles"
  ON public.conversation_members FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid() OR public.is_conversation_admin(conversation_id, auth.uid())
  );

CREATE POLICY "Users can leave or admins can remove members"
  ON public.conversation_members FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid() OR public.is_conversation_admin(conversation_id, auth.uid())
  );

-- MESSAGES
CREATE POLICY "Members can read messages in their conversations"
  ON public.messages FOR SELECT
  TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "Members can insert messages respecting admin-only rule"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id, auth.uid())
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = conversation_id AND c.type = 'group' AND c.only_admins_can_send = TRUE
      )
      OR public.is_conversation_admin(conversation_id, auth.uid())
    )
  );

CREATE POLICY "Senders can edit or soft-delete their own messages"
  ON public.messages FOR UPDATE
  TO authenticated
  USING (sender_id = auth.uid())
  WITH CHECK (sender_id = auth.uid());

-- MESSAGE RECEIPTS
CREATE POLICY "Members can read receipts for accessible messages"
  ON public.message_receipts FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Users can upsert their own receipts"
  ON public.message_receipts FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own receipts"
  ON public.message_receipts FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- MESSAGE REACTIONS
CREATE POLICY "Members can read message reactions"
  ON public.message_reactions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Members can add reactions"
  ON public.message_reactions FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Users can remove own reactions"
  ON public.message_reactions FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ATTACHMENTS
CREATE POLICY "Members can view attachments"
  ON public.attachments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Senders can register attachments"
  ON public.attachments FOR INSERT
  TO authenticated
  WITH CHECK (uploader_id = auth.uid());

-- USER STATUS
CREATE POLICY "Users can view non-expired statuses respecting blocks and privacy"
  ON public.user_status FOR SELECT
  TO authenticated
  USING (
    expires_at > NOW()
    AND (
      user_id = auth.uid()
      OR (
        NOT public.is_blocked_between(auth.uid(), user_id)
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_id AND p.status_visibility <> 'nobody'
        )
      )
    )
  );

CREATE POLICY "Users can create own statuses"
  ON public.user_status FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own statuses"
  ON public.user_status FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- STATUS VIEWS
CREATE POLICY "Status owner or viewer can read views"
  ON public.status_views FOR SELECT
  TO authenticated
  USING (
    viewer_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_status s WHERE s.id = status_id AND s.user_id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can record status view"
  ON public.status_views FOR INSERT
  TO authenticated
  WITH CHECK (viewer_id = auth.uid());

-- USER BLOCKS
CREATE POLICY "Users can read their own blocks"
  ON public.user_blocks FOR SELECT
  TO authenticated
  USING (blocker_id = auth.uid());

CREATE POLICY "Users can create blocks"
  ON public.user_blocks FOR INSERT
  TO authenticated
  WITH CHECK (blocker_id = auth.uid());

CREATE POLICY "Users can remove own blocks"
  ON public.user_blocks FOR DELETE
  TO authenticated
  USING (blocker_id = auth.uid());

-- DEVICE TOKENS
CREATE POLICY "Users manage only their own device tokens"
  ON public.device_tokens FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- CALLS
CREATE POLICY "Participants can read call records"
  ON public.calls FOR SELECT
  TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid());

CREATE POLICY "Caller can initiate call"
  ON public.calls FOR INSERT
  TO authenticated
  WITH CHECK (caller_id = auth.uid());

CREATE POLICY "Participants can update call status"
  ON public.calls FOR UPDATE
  TO authenticated
  USING (caller_id = auth.uid() OR callee_id = auth.uid());

-- NOTIFICATIONS
CREATE POLICY "Users read and update only own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users mark own notifications read"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ABUSE REPORTS
CREATE POLICY "Users can create abuse reports and read own submissions"
  ON public.abuse_reports FOR SELECT
  TO authenticated
  USING (reporter_id = auth.uid());

CREATE POLICY "Users can submit abuse reports"
  ON public.abuse_reports FOR INSERT
  TO authenticated
  WITH CHECK (reporter_id = auth.uid());
