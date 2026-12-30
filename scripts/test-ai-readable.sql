\set ON_ERROR_STOP on
-- "May an AI read this?" for notes, moments, action items and Lexicon pages (20261230130000).
-- Only a fresh disposable database; never run against an application database.
DO $$ BEGIN
 IF current_database() <> 'ai_readable_test' THEN RAISE EXCEPTION 'ai_readable_test only'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE TABLE public.contacts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, name text NOT NULL, aliases text[] DEFAULT '{}', is_sensitive boolean DEFAULT false, merged_into uuid, ai_visibility text NOT NULL DEFAULT 'visible');
CREATE TABLE public.mcp_preferences(user_id uuid PRIMARY KEY, hide_sensitive_from_ai boolean NOT NULL DEFAULT true);
CREATE TABLE public.notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, label text, metadata jsonb, ai_visibility text NOT NULL DEFAULT 'visible');
CREATE TABLE public.moments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, title text, description text, happened_at timestamptz, happened_end timestamptz, person_id uuid, category text, status text, ai_visibility text NOT NULL DEFAULT 'visible', deleted_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.moment_participants(moment_id uuid NOT NULL, person_id uuid NOT NULL);
CREATE TABLE public.action_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, label text, contact_id uuid, source_note_id uuid, ai_visibility text NOT NULL DEFAULT 'visible');
CREATE TABLE public.wiki_pages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, title text NOT NULL);
CREATE TABLE public.collection_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, ai_visibility text NOT NULL DEFAULT 'visible');
CREATE TABLE public.note_ai_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, note_id uuid, state text, last_error text, attempts int DEFAULT 0, desired_fingerprint text, first_dirty_at timestamptz, last_dirty_at timestamptz, next_eligible_at timestamptz);
CREATE TABLE public.note_ai_completions(job_id uuid, fingerprint text);
-- As it stands live before this step.
CREATE VIEW public.world_events WITH (security_invoker = on) AS
 SELECT m.id, m.user_id, 'moment'::text AS source_table, m.title, m.description, m.happened_at, m.happened_end, m.person_id, m.category, m.status, m.ai_visibility, m.created_at, m.updated_at
 FROM public.moments m WHERE m.deleted_at IS NULL;

\ir ../supabase/migrations/20261230130000_ai_readable_is_one_question.sql
-- Running it twice changes nothing.
\ir ../supabase/migrations/20261230130000_ai_readable_is_one_question.sql

\set me '00000000-0000-4000-8000-000000000001'
\set other '00000000-0000-4000-8000-000000000002'
INSERT INTO public.contacts(id,user_id,name,aliases,is_sensitive,merged_into) VALUES
 ('00000000-0000-4000-8000-0000000000a1',:'me','Sam Hart','{Sammy}',true,NULL),
 ('00000000-0000-4000-8000-0000000000a2',:'me','Anna Berg',NULL,false,NULL),
 ('00000000-0000-4000-8000-0000000000a3',:'me','Sam (double)','{}',true,'00000000-0000-4000-8000-0000000000a1'),
 ('00000000-0000-4000-8000-0000000000a4',:'other','Anna Berg','{}',true,NULL);
INSERT INTO public.notes(id,user_id,label,metadata,ai_visibility) VALUES
 ('00000000-0000-4000-8000-0000000000b1',:'me','closed: sam','{"matched_people":[{"name":"Me","is_self":true},{"name":"Sam","contact_id":"00000000-0000-4000-8000-0000000000a1"}],"ai_skipped":"sensitive_person"}','visible'),
 (gen_random_uuid(),:'me','closed: sam as a plain id','{"matched_people":["00000000-0000-4000-8000-0000000000a1"]}','visible'),
 (gen_random_uuid(),:'me','open: anna','{"matched_people":[{"name":"Anna","contact_id":"00000000-0000-4000-8000-0000000000a2"}]}','visible'),
 (gen_random_uuid(),:'me','open: nobody',NULL,'visible'),
 (gen_random_uuid(),:'me','open: strange metadata','{"matched_people":"Sam"}','visible'),
 ('00000000-0000-4000-8000-0000000000b2',:'me','closed: hidden','{}','hidden');
INSERT INTO public.moments(id,user_id,title,person_id,ai_visibility) VALUES
 (gen_random_uuid(),:'me','closed: filed under sam','00000000-0000-4000-8000-0000000000a1','visible'),
 ('00000000-0000-4000-8000-0000000000c1',:'me','closed: sam took part','00000000-0000-4000-8000-0000000000a2','visible'),
 (gen_random_uuid(),:'me','open: anna','00000000-0000-4000-8000-0000000000a2','visible'),
 (gen_random_uuid(),:'me','open: nobody',NULL,'visible'),
 (gen_random_uuid(),:'me','closed: hidden',NULL,'hidden');
INSERT INTO public.moment_participants VALUES ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000a1');
INSERT INTO public.action_items(user_id,label,contact_id,source_note_id,ai_visibility) VALUES
 (:'me','closed: sam','00000000-0000-4000-8000-0000000000a1',NULL,'visible'),
 (:'me','closed: from a note about sam',NULL,'00000000-0000-4000-8000-0000000000b1','visible'),
 (:'me','closed: from a hidden note',NULL,'00000000-0000-4000-8000-0000000000b2','visible'),
 (:'me','open: anna','00000000-0000-4000-8000-0000000000a2',NULL,'visible'),
 (:'me','closed: hidden',NULL,NULL,'hidden');
INSERT INTO public.wiki_pages(user_id,title) VALUES (:'me','Sam Hart'),(:'me',' sammy '),(:'me','Anna Berg'),(:'me','Samba');

CREATE TEMP VIEW answers AS
 SELECT label, public.ai_readable(n) AS open FROM public.notes n
 UNION ALL SELECT title, public.ai_readable(m) FROM public.moments m
 UNION ALL SELECT 'world ' || title, ai_readable FROM public.world_events
 UNION ALL SELECT label, public.ai_readable(a) FROM public.action_items a
 UNION ALL SELECT CASE WHEN btrim(lower(title)) IN ('sam hart','sammy') THEN 'closed: page ' ELSE 'open: page ' END || title, public.ai_readable(w) FROM public.wiki_pages w;
DO $$ DECLARE wrong text; BEGIN
 SELECT string_agg(label, '; ') INTO wrong FROM answers WHERE open IS DISTINCT FROM (label LIKE '%open: %');
 IF wrong IS NOT NULL THEN RAISE EXCEPTION 'wrong answer for: %', wrong; END IF;
 IF public.ai_can_see('00000000-0000-4000-8000-000000000001','note','00000000-0000-4000-8000-0000000000b1') THEN RAISE EXCEPTION 'the write guard lets a note about a sensitive person through'; END IF;
 IF public.ai_can_see('00000000-0000-4000-8000-000000000002','note',(SELECT id FROM public.notes WHERE label='open: anna')) THEN RAISE EXCEPTION 'the write guard lets another account through'; END IF;
 IF has_function_privilege('anon','public.ai_readable(public.notes)','execute') OR has_function_privilege('anon','public.ai_sensitive_people(uuid)','execute') THEN RAISE EXCEPTION 'a visitor may ask'; END IF;
END $$;

-- The owner's switch: with it off only the rows' own flag counts.
INSERT INTO public.mcp_preferences VALUES (:'me', false);
DO $$ DECLARE wrong text; BEGIN
 SELECT string_agg(label, '; ') INTO wrong FROM answers WHERE open IS DISTINCT FROM (label NOT LIKE '%hidden%');
 IF wrong IS NOT NULL THEN RAISE EXCEPTION 'switch off, wrong answer for: %', wrong; END IF;
END $$;
DELETE FROM public.mcp_preferences;

-- Taking the mark off opens everything at once and queues the notes that were left unread.
INSERT INTO public.note_ai_jobs(id,user_id,note_id,state,desired_fingerprint) VALUES
 ('00000000-0000-4000-8000-0000000000d1',:'me','00000000-0000-4000-8000-0000000000b1','completed','f'),
 ('00000000-0000-4000-8000-0000000000d2',:'me','00000000-0000-4000-8000-0000000000b2','completed','f');
INSERT INTO public.note_ai_completions SELECT id,'f' FROM public.note_ai_jobs;
UPDATE public.contacts SET is_sensitive=false WHERE id='00000000-0000-4000-8000-0000000000a1';
DO $$ BEGIN
 IF NOT (SELECT public.ai_readable(n) FROM public.notes n WHERE label='closed: sam') THEN RAISE EXCEPTION 'unmarking did not open the note'; END IF;
 IF (SELECT array_agg(state ORDER BY id) FROM public.note_ai_jobs) <> '{pending,completed}' THEN RAISE EXCEPTION 'the wrong notes were queued again'; END IF;
 IF (SELECT count(*) FROM public.note_ai_completions) <> 1 THEN RAISE EXCEPTION 'the finished mark of the queued note is still there'; END IF;
END $$;
\echo 'ai readable: all assertions passed'
