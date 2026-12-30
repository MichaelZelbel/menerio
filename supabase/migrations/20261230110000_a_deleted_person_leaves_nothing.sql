-- "Delete person" says it cannot be undone. It has to remove what it says.
--
-- WHY: documents about the person, the chat with their profile, their marks on
-- moments and open suggestions about them are joined by a plain id, without a
-- foreign key, so they stayed after the person was deleted. A suggestion about
-- nobody then sat in the Review queue for good.
--
-- NOW: a trigger removes them with the person, for every way of deleting.
-- Moments stay: they are events of the user's own life. They only lose the
-- link to the person. Suggested moments stay as well, for the same reason.
CREATE OR REPLACE FUNCTION public.contact_delete_leaves_nothing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.person_documents WHERE user_id = OLD.user_id AND person_id = OLD.id;
  DELETE FROM public.conversation_messages WHERE user_id = OLD.user_id AND person_id = OLD.id;
  DELETE FROM public.moment_participants mp
   USING public.moments m
   WHERE m.id = mp.moment_id AND m.user_id = OLD.user_id AND mp.person_id = OLD.id;
  UPDATE public.moments SET person_id = NULL WHERE user_id = OLD.user_id AND person_id = OLD.id;
  DELETE FROM public.review_queue
   WHERE user_id = OLD.user_id
     AND status IN ('pending', 'pending_review', 'auto_applied_unreviewed')
     AND suggestion_type <> 'add_moment'
     AND (target_entity_id = OLD.id OR payload::text LIKE '%' || OLD.id::text || '%');
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.contact_delete_leaves_nothing() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS contact_delete_leaves_nothing ON public.contacts;
CREATE TRIGGER contact_delete_leaves_nothing
  AFTER DELETE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contact_delete_leaves_nothing();

-- A merge moved the documents to the surviving person but not the chat, which
-- was then on nobody's page.
CREATE OR REPLACE FUNCTION public.contact_merge_moves_chat()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.conversation_messages SET person_id = NEW.merged_into
   WHERE user_id = NEW.user_id AND person_id = NEW.id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.contact_merge_moves_chat() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS contact_merge_moves_chat ON public.contacts;
CREATE TRIGGER contact_merge_moves_chat
  AFTER UPDATE OF merged_into ON public.contacts
  FOR EACH ROW
  WHEN (OLD.merged_into IS NULL AND NEW.merged_into IS NOT NULL AND NEW.merged_into <> NEW.id)
  EXECUTE FUNCTION public.contact_merge_moves_chat();
