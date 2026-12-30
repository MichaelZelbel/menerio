-- The last traces of phase 2 (docs/superpowers/plans/2026-09-29-admin-privacy-and-avatar-removal.md,
-- Task 11): columns that only ever held pictures or copies of private text.
--
-- Written on 2026-12-30. Before it is applied the site must be published
-- without the `ai_reason` reset in ModerationPanel, or the admin's "review
-- again" button asks for a column that is gone.
--
-- It refuses to run while any of the four columns still holds a value, so it
-- can never delete anything: on 2026-12-30 all four were empty. The bucket is
-- not deleted here, because Supabase refuses that from SQL; it is empty and
-- goes with `node scripts/oneoff/empty-avatars-bucket.mjs --apply --delete-bucket`.
-- The way back is scripts/oneoff/privacy-cleanup-rollback.sql.
DO $$
DECLARE
  left_over bigint := 0;
  n bigint;
  col record;
BEGIN
  FOR col IN
    SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public'
       AND (table_name, column_name) IN (
         ('profiles', 'avatar_url'),
         ('moderation_review_queue', 'content_snapshot'),
         ('moderation_review_queue', 'ai_reason'),
         ('moderation_events', 'flagged_content'))
  LOOP
    EXECUTE format('SELECT count(%I) FROM public.%I', col.column_name, col.table_name) INTO n;
    left_over := left_over + n;
  END LOOP;
  IF left_over > 0 THEN
    RAISE EXCEPTION 'privacy cleanup: % value(s) are still stored in the columns to drop', left_over;
  END IF;

  -- In the same block as the check: a client that runs a file statement by
  -- statement would otherwise go on dropping after the check had refused.
  ALTER TABLE public.moderation_review_queue DROP CONSTRAINT IF EXISTS moderation_review_queue_no_copy;
  ALTER TABLE public.moderation_review_queue DROP COLUMN IF EXISTS content_snapshot;
  ALTER TABLE public.moderation_review_queue DROP COLUMN IF EXISTS ai_reason;
  ALTER TABLE public.moderation_events DROP CONSTRAINT IF EXISTS moderation_events_no_copy;
  ALTER TABLE public.moderation_events DROP COLUMN IF EXISTS flagged_content;
  ALTER TABLE public.profiles DROP COLUMN IF EXISTS avatar_url;
END $$;

-- PostgREST keeps the old column list until it is told.
NOTIFY pgrst, 'reload schema';
