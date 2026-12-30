-- "May an AI read this?" has one answer for a note, a moment, an action item and
-- a Lexicon page, and every server function asks for it here.
--
-- The app promises that marking a person sensitive hides "everything linked to
-- them from all AI features". The check for that lived in a few of the tools;
-- about forty other places asked only whether the row itself was hidden, so
-- get_note, list_recent_notes, get_group, the digests, the Lexicon and the group
-- suggestions still read notes about such a person. (On 2026-12-30 nobody was
-- marked sensitive in the live database, so nothing had come out.)
--
-- PostgREST offers a function over a row as a column: `.eq("ai_readable", true)`
-- filters by it and `.select("ai_readable")` returns it. Nothing is stored, so
-- marking and unmarking a person takes effect at once and changes no note.
--
-- The four answers are plpgsql: it keeps its plan from row to row, and these are
-- asked once per row. SECURITY INVOKER: the signed-in user sees only their own people here through
-- row-level security, and the service role is filtered by the row's owner.

CREATE INDEX IF NOT EXISTS contacts_sensitive_idx
  ON public.contacts (user_id) WHERE is_sensitive;

-- No SET search_path, on purpose: with one it cannot be folded into the queries
-- below, and asking about 8,000 notes took 1.4 seconds instead of 0.3. Every name
-- in it carries its schema.
CREATE OR REPLACE FUNCTION public.ai_sensitive_people(_user_id uuid)
 RETURNS SETOF public.contacts
 LANGUAGE sql
 STABLE
AS $function$
  SELECT c.* FROM public.contacts c
  WHERE c.user_id = _user_id AND c.is_sensitive AND c.merged_into IS NULL
    AND COALESCE((SELECT p.hide_sensitive_from_ai FROM public.mcp_preferences p WHERE p.user_id = _user_id), true)
$function$;

-- matched_people holds {name, contact_id, canonical_name}; a plain id string is
-- still read as an id, as in _shared/mc-visibility.ts.
CREATE OR REPLACE FUNCTION public.ai_readable(n public.notes)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN n.ai_visibility = 'visible' AND (
    jsonb_typeof(n.metadata->'matched_people') IS DISTINCT FROM 'array'
    OR NOT EXISTS (
      SELECT 1 FROM public.ai_sensitive_people(n.user_id) c
      WHERE n.metadata->'matched_people' @> jsonb_build_array(jsonb_build_object('contact_id', c.id))
         OR n.metadata->'matched_people' @> jsonb_build_array(c.id)
    ));
END
$function$;

CREATE OR REPLACE FUNCTION public.ai_readable(m public.moments)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN m.ai_visibility = 'visible' AND NOT EXISTS (
    SELECT 1 FROM public.ai_sensitive_people(m.user_id) c
    WHERE c.id = m.person_id
       OR EXISTS (SELECT 1 FROM public.moment_participants mp WHERE mp.moment_id = m.id AND mp.person_id = c.id));
END
$function$;

CREATE OR REPLACE FUNCTION public.ai_readable(a public.action_items)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN a.ai_visibility = 'visible'
    AND NOT EXISTS (SELECT 1 FROM public.ai_sensitive_people(a.user_id) c WHERE c.id = a.contact_id)
    -- An action item repeats a sentence of the note it came from.
    AND NOT EXISTS (SELECT 1 FROM public.notes n WHERE n.id = a.source_note_id AND NOT public.ai_readable(n));
END
$function$;

-- A Lexicon page about a person carries their name or one of their aliases.
CREATE OR REPLACE FUNCTION public.ai_readable(w public.wiki_pages)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN NOT EXISTS (
    SELECT 1 FROM public.ai_sensitive_people(w.user_id) c
    WHERE lower(btrim(w.title)) = lower(btrim(c.name))
       OR lower(btrim(w.title)) IN (SELECT lower(btrim(a)) FROM unnest(c.aliases) a));
END
$function$;

DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.ai_sensitive_people(uuid)', 'public.ai_readable(public.notes)', 'public.ai_readable(public.moments)',
    'public.ai_readable(public.action_items)', 'public.ai_readable(public.wiki_pages)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn);
  END LOOP;
END $$;

-- The write guard of the assistant tools gives the same answer.
CREATE OR REPLACE FUNCTION public.ai_can_see(_user_id uuid, _kind text, _id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(CASE _kind
    WHEN 'note' THEN (SELECT public.ai_readable(n) FROM public.notes n WHERE n.id = _id AND n.user_id = _user_id)
    WHEN 'moment' THEN (SELECT public.ai_readable(m) FROM public.moments m WHERE m.id = _id AND m.user_id = _user_id)
    WHEN 'action_item' THEN (SELECT public.ai_readable(a) FROM public.action_items a WHERE a.id = _id AND a.user_id = _user_id)
    WHEN 'contact' THEN (SELECT c.ai_visibility = 'visible' FROM public.contacts c WHERE c.id = _id AND c.user_id = _user_id)
    WHEN 'collection_item' THEN (SELECT i.ai_visibility = 'visible' FROM public.collection_items i WHERE i.id = _id AND i.user_id = _user_id)
  END, false)
$function$;

-- The World copy for Mission Control reads moments through this view.
CREATE OR REPLACE VIEW public.world_events WITH (security_invoker = on) AS
  SELECT m.id, m.user_id, 'moment'::text AS source_table, m.title, m.description, m.happened_at, m.happened_end,
    m.person_id, m.category, m.status, m.ai_visibility, m.created_at, m.updated_at,
    public.ai_readable(m) AS ai_readable
  FROM public.moments m
  WHERE m.deleted_at IS NULL;
GRANT SELECT ON public.world_events TO authenticated, service_role;

-- process-note leaves a note about a sensitive person unread and marks it
-- `ai_skipped`. Taking the mark off the person queues those notes again;
-- otherwise they would stay out of the search by meaning until someone edits them.
CREATE OR REPLACE FUNCTION public.read_notes_of_person_no_longer_sensitive()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  WITH again AS (
    UPDATE public.note_ai_jobs j
    SET state = 'pending', last_error = NULL, attempts = 0, first_dirty_at = now(), last_dirty_at = now(),
        next_eligible_at = now() + interval '2 minutes'
    FROM public.notes n
    WHERE n.user_id = NEW.user_id AND n.metadata->>'ai_skipped' = 'sensitive_person'
      AND n.metadata->'matched_people' @> jsonb_build_array(jsonb_build_object('contact_id', NEW.id))
      AND j.note_id = n.id AND j.user_id = n.user_id AND j.state = 'completed'
    RETURNING j.id, j.desired_fingerprint
  )
  DELETE FROM public.note_ai_completions c USING again
  WHERE c.job_id = again.id AND c.fingerprint = again.desired_fingerprint;
  RETURN NEW;
END
$function$;
REVOKE EXECUTE ON FUNCTION public.read_notes_of_person_no_longer_sensitive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS read_notes_of_person_no_longer_sensitive ON public.contacts;
CREATE TRIGGER read_notes_of_person_no_longer_sensitive
  AFTER UPDATE OF is_sensitive ON public.contacts
  FOR EACH ROW WHEN (OLD.is_sensitive IS TRUE AND NEW.is_sensitive IS NOT TRUE)
  EXECUTE FUNCTION public.read_notes_of_person_no_longer_sensitive();

NOTIFY pgrst, 'reload schema';
