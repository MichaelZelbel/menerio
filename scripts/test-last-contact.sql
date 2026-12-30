\set ON_ERROR_STOP on
-- Logging a contact moves "last contact" forward and never back (20261230120000).
-- Only a fresh disposable database; never run against an application database.
DO $$ BEGIN
 IF current_database() <> 'last_contact_test' THEN RAISE EXCEPTION 'last_contact_test only'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE TABLE public.contacts(id int PRIMARY KEY, user_id int NOT NULL, last_contact_date date);
CREATE TABLE public.contact_interactions(user_id int NOT NULL, contact_id int NOT NULL, interaction_date date NOT NULL DEFAULT CURRENT_DATE);
\ir ../supabase/migrations/20261230120000_last_contact_only_moves_forward.sql
GRANT SELECT, UPDATE ON public.contacts TO authenticated;
GRANT INSERT ON public.contact_interactions TO authenticated;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON public.contacts TO authenticated USING (user_id = 1);
INSERT INTO public.contacts VALUES (1,1,NULL),(2,1,CURRENT_DATE),(3,2,NULL);
-- The app logs with the user's own rights.
SET ROLE authenticated;
INSERT INTO public.contact_interactions VALUES (1,1,CURRENT_DATE-30),(1,2,CURRENT_DATE-30),(1,3,CURRENT_DATE);
RESET ROLE;
DO $$ BEGIN
 IF (SELECT last_contact_date FROM public.contacts WHERE id=1) IS DISTINCT FROM CURRENT_DATE-30 THEN RAISE EXCEPTION 'the first contact was not kept'; END IF;
 IF (SELECT last_contact_date FROM public.contacts WHERE id=2) <> CURRENT_DATE THEN RAISE EXCEPTION 'last contact moved back'; END IF;
 IF (SELECT last_contact_date FROM public.contacts WHERE id=3) IS NOT NULL THEN RAISE EXCEPTION 'another account was touched'; END IF;
END $$;
INSERT INTO public.contact_interactions VALUES (1,1,CURRENT_DATE),(1,1,CURRENT_DATE+30);
DO $$ BEGIN
 IF (SELECT last_contact_date FROM public.contacts WHERE id=1) <> CURRENT_DATE THEN RAISE EXCEPTION 'last contact wrong after a newer and a planned one'; END IF;
END $$;
\echo 'last contact: all assertions passed'
