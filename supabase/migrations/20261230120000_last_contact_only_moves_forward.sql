-- "Last contact" is the newest day the user was in touch with a person.
--
-- WHY: every way of logging a contact wrote its own day over it. Logging last
-- month's meeting today moved "last contact" back to last month, although there
-- was a call this morning, and the reminder "you have not been in touch" came
-- again. Logging from a note in the app did not touch it at all.
--
-- NOW: the database does it, for every way of logging, and only forwards. A day
-- in the future is a plan, not a contact (one day of slack for time zones).
-- Runs with the caller's own rights, and only on a person of the same account.
CREATE OR REPLACE FUNCTION public.contact_interaction_moves_last_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.contacts SET last_contact_date = NEW.interaction_date
   WHERE id = NEW.contact_id
     AND user_id = NEW.user_id
     AND NEW.interaction_date <= CURRENT_DATE + 1
     AND (last_contact_date IS NULL OR last_contact_date < NEW.interaction_date);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.contact_interaction_moves_last_contact() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS contact_interaction_moves_last_contact ON public.contact_interactions;
CREATE TRIGGER contact_interaction_moves_last_contact
  AFTER INSERT ON public.contact_interactions
  FOR EACH ROW EXECUTE FUNCTION public.contact_interaction_moves_last_contact();
