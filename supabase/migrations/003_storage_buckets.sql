-- ============================================================================
-- ISKU XIDHKA BULSHADA — 003 Private Storage Buckets & Storage RLS Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('group-avatars', 'group-avatars', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('chat-media', 'chat-media', FALSE, 52428800, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'application/pdf', 'application/zip', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('voice-notes', 'voice-notes', FALSE, 15728640, ARRAY['audio/mpeg', 'audio/mp4', 'audio/m4a', 'audio/webm', 'audio/ogg', 'audio/wav']),
  ('status-media', 'status-media', FALSE, 31457280, ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage access policies (files must be uploaded inside user's or conversation's prefix)
CREATE POLICY "Users can upload own avatar"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Authenticated users can read avatars via signed URLs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'avatars');

CREATE POLICY "Conversation members can upload chat media and voice notes"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('chat-media', 'voice-notes')
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

CREATE POLICY "Conversation members can access chat media and voice notes"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('chat-media', 'voice-notes')
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

CREATE POLICY "Users can upload own status media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'status-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Authenticated users can view non-blocked status media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'status-media'
    AND NOT public.is_blocked_between(auth.uid(), ((storage.foldername(name))[1])::uuid)
  );
