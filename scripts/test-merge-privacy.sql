\set ON_ERROR_STOP on
-- A merge keeps the two privacy marks (20261230100000). Only a fresh disposable
-- database; never run against an application database.
DO $$ BEGIN
 IF current_database() <> 'merge_privacy_test' THEN RAISE EXCEPTION 'merge_privacy_test only'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE TABLE public.contacts(id int PRIMARY KEY, user_id int NOT NULL, merged_into int, is_sensitive boolean NOT NULL DEFAULT false, ai_visibility text NOT NULL DEFAULT 'visible');
\ir ../supabase/migrations/20261230100000_a_merge_keeps_a_person_private.sql
INSERT INTO public.contacts(id,user_id,is_sensitive,ai_visibility) VALUES
 (1,1,true,'visible'),(2,1,false,'visible'),   -- sensitive into plain
 (3,1,false,'hidden'),(4,1,false,'visible'),   -- hidden into plain
 (5,1,false,'visible'),(6,1,true,'hidden'),    -- plain into private
 (7,1,false,'visible'),(8,1,false,'visible'),  -- plain into plain
 (9,1,true,'hidden'),                          -- into one's own profile
 (10,2,false,'visible');                       -- another account
UPDATE public.contacts SET merged_into = v.t FROM (VALUES (1,2),(3,4),(5,6),(7,8),(9,9)) v(s,t) WHERE id = v.s;
DO $$BEGIN
 IF NOT (SELECT is_sensitive AND ai_visibility='visible' FROM public.contacts WHERE id=2) THEN RAISE EXCEPTION 'the sensitive mark was lost'; END IF;
 IF NOT (SELECT ai_visibility='hidden' AND NOT is_sensitive FROM public.contacts WHERE id=4) THEN RAISE EXCEPTION 'hidden from AI was lost'; END IF;
 IF NOT (SELECT is_sensitive AND ai_visibility='hidden' FROM public.contacts WHERE id=6) THEN RAISE EXCEPTION 'a private survivor was opened'; END IF;
 IF (SELECT is_sensitive OR ai_visibility<>'visible' FROM public.contacts WHERE id=8) THEN RAISE EXCEPTION 'a plain merge became private'; END IF;
 IF (SELECT is_sensitive FROM public.contacts WHERE id=10) THEN RAISE EXCEPTION 'another account was touched'; END IF;
END $$;
\echo 'merge privacy: all assertions passed'
