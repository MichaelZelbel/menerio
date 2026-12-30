-- The way back from 20261008100000_privacy_cleanup_columns.sql: the four
-- columns and their two rules, as they were on 2026-12-30. They were empty, so
-- nothing has to be restored into them. Safe to run twice.
-- Run it with scripts/rehearsal/prod-apply.sh, then delete the row
-- '20261008100000' from supabase_migrations.schema_migrations.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.moderation_events ADD COLUMN IF NOT EXISTS flagged_content text;
ALTER TABLE public.moderation_review_queue ADD COLUMN IF NOT EXISTS content_snapshot text;
ALTER TABLE public.moderation_review_queue ADD COLUMN IF NOT EXISTS ai_reason text;
ALTER TABLE public.moderation_events DROP CONSTRAINT IF EXISTS moderation_events_no_copy;
ALTER TABLE public.moderation_events ADD CONSTRAINT moderation_events_no_copy CHECK (flagged_content IS NULL);
ALTER TABLE public.moderation_review_queue DROP CONSTRAINT IF EXISTS moderation_review_queue_no_copy;
ALTER TABLE public.moderation_review_queue ADD CONSTRAINT moderation_review_queue_no_copy
  CHECK (content_snapshot IS NULL AND ai_reason IS NULL);
INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', false) ON CONFLICT (id) DO NOTHING;
NOTIFY pgrst, 'reload schema';
