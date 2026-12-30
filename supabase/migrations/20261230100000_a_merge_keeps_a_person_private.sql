-- Merging a person marked sensitive, or hidden from AI, keeps the mark.
--
-- WHY: a merge moves everything about the retired contact to the surviving one,
-- its notes and moments included, but not the two privacy marks. Merging a
-- sensitive "Bob" into a plain "Robert" therefore showed every note about Bob
-- to the AI chat and to connected assistants, without a word. (Open item of
-- docs/AUDIT_2026-09-30.md.)
--
-- NOW: the most private of the two wins, as it already does for the sections a
-- merge brings together. Taking the mark off is one click on the person's page;
-- taking a note back from an assistant that has read it is not possible.
-- A merge into the user's own profile has no surviving contact and is left alone.
CREATE OR REPLACE FUNCTION public.contact_merge_keeps_privacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.contacts
     SET is_sensitive = is_sensitive OR NEW.is_sensitive,
         ai_visibility = CASE WHEN ai_visibility = 'visible' THEN NEW.ai_visibility ELSE ai_visibility END
   WHERE id = NEW.merged_into AND user_id = NEW.user_id
     AND ((NEW.is_sensitive AND NOT is_sensitive)
          OR (NEW.ai_visibility <> 'visible' AND ai_visibility = 'visible'));
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.contact_merge_keeps_privacy() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS contact_merge_keeps_privacy ON public.contacts;
CREATE TRIGGER contact_merge_keeps_privacy
  AFTER UPDATE OF merged_into ON public.contacts
  FOR EACH ROW
  WHEN (OLD.merged_into IS NULL AND NEW.merged_into IS NOT NULL AND NEW.merged_into <> NEW.id)
  EXECUTE FUNCTION public.contact_merge_keeps_privacy();
