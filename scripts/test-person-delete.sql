\set ON_ERROR_STOP on
-- Deleting a person removes what was written about them; a merge takes the chat
-- along (20261230110000). Only a fresh disposable database; never run against an
-- application database.
DO $$ BEGIN
 IF current_database() <> 'person_delete_test' THEN RAISE EXCEPTION 'person_delete_test only'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE TABLE public.contacts(id uuid PRIMARY KEY, user_id int NOT NULL, merged_into uuid);
CREATE TABLE public.person_documents(user_id int, person_id uuid);
CREATE TABLE public.conversation_messages(user_id int, person_id uuid);
CREATE TABLE public.moments(id int PRIMARY KEY, user_id int, person_id uuid);
CREATE TABLE public.moment_participants(moment_id int, person_id uuid);
CREATE TABLE public.review_queue(id int PRIMARY KEY, user_id int, status text, suggestion_type text, target_entity_id uuid, payload jsonb NOT NULL DEFAULT '{}');
\ir ../supabase/migrations/20261230110000_a_deleted_person_leaves_nothing.sql
-- a: deleted. b: stays. c: merged into b. x: another account's row with a's id in it.
\set a '''aaaaaaaa-0000-4000-8000-000000000000'''
\set b '''bbbbbbbb-0000-4000-8000-000000000000'''
\set c '''cccccccc-0000-4000-8000-000000000000'''
INSERT INTO public.contacts VALUES (:a,1),(:b,1),(:c,1);
INSERT INTO public.person_documents VALUES (1,:a),(1,:b),(2,:a);
INSERT INTO public.conversation_messages VALUES (1,:a),(1,:b),(1,:c),(2,:a);
INSERT INTO public.moments VALUES (1,1,:a),(2,1,:b),(3,2,:a);
INSERT INTO public.moment_participants VALUES (1,:a),(1,:b),(2,:b),(3,:a);
INSERT INTO public.review_queue(id,user_id,status,suggestion_type,target_entity_id,payload) VALUES
 (1,1,'pending_review','add_profile_entry',NULL,jsonb_build_object('contact_id',:a)),
 (2,1,'auto_applied_unreviewed','add_alias',:a,'{}'),
 (3,1,'pending','merge_duplicate_person',NULL,jsonb_build_object('merge_contact_ids',jsonb_build_array(:b,:a))),
 (4,1,'kept','add_profile_entry',NULL,jsonb_build_object('contact_id',:a)),          -- history stays
 (5,1,'pending_review','add_moment',NULL,jsonb_build_object('contact_ids',jsonb_build_array(:a))), -- the user's own event
 (6,1,'pending_review','add_profile_entry',NULL,jsonb_build_object('contact_id',:b)),
 (7,2,'pending_review','add_profile_entry',NULL,jsonb_build_object('contact_id',:a));
UPDATE public.contacts SET merged_into=:b WHERE id=:c;
DO $$BEGIN
 IF (SELECT count(*) FROM public.conversation_messages WHERE user_id=1 AND person_id='bbbbbbbb-0000-4000-8000-000000000000')<>2 THEN RAISE EXCEPTION 'the chat did not follow the merge'; END IF;
END $$;
DELETE FROM public.contacts WHERE id=:a;
DO $$DECLARE a uuid:='aaaaaaaa-0000-4000-8000-000000000000'; BEGIN
 IF EXISTS(SELECT FROM public.person_documents WHERE user_id=1 AND person_id=a) THEN RAISE EXCEPTION 'documents stayed'; END IF;
 IF EXISTS(SELECT FROM public.conversation_messages WHERE user_id=1 AND person_id=a) THEN RAISE EXCEPTION 'the chat stayed'; END IF;
 IF (SELECT array_agg(moment_id||left(person_id::text,1) ORDER BY 1) FROM public.moment_participants) <> '{1b,2b,3a}' THEN RAISE EXCEPTION 'wrong marks on moments'; END IF;
 IF (SELECT count(*) FROM public.moments)<>3 OR EXISTS(SELECT FROM public.moments WHERE user_id=1 AND person_id=a) THEN RAISE EXCEPTION 'moments wrong'; END IF;
 IF (SELECT array_agg(id ORDER BY id) FROM public.review_queue) <> '{4,5,6,7}' THEN RAISE EXCEPTION 'wrong suggestions removed'; END IF;
 IF NOT EXISTS(SELECT FROM public.person_documents WHERE user_id=2 AND person_id=a) OR NOT EXISTS(SELECT FROM public.conversation_messages WHERE user_id=2 AND person_id=a) THEN RAISE EXCEPTION 'another account was touched'; END IF;
END $$;
\echo 'person delete: all assertions passed'
