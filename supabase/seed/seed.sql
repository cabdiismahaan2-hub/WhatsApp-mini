-- ============================================================================
-- ISKU XIDHKA BULSHADA — Development Seed Reference
-- Note: In Supabase, auth.users entries are created via Supabase Auth API
-- (supabase.auth.admin.createUser). Run `npx tsx backend/src/database/seed.ts`
-- or use this SQL after creating test auth users.
-- ============================================================================

-- Ensure cleanup of expired statuses (can be scheduled via pg_cron)
DELETE FROM public.user_status WHERE expires_at < NOW();
