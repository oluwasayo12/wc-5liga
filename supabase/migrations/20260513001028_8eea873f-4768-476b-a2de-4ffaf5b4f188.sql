
CREATE OR REPLACE FUNCTION public.protect_entry_scoring_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role') = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.total_points IS DISTINCT FROM OLD.total_points THEN
    NEW.total_points := OLD.total_points;
  END IF;
  IF NEW.rank IS DISTINCT FROM OLD.rank THEN
    NEW.rank := OLD.rank;
  END IF;
  IF NEW.players IS DISTINCT FROM OLD.players THEN
    NEW.players := OLD.players;
  END IF;
  IF NEW.ticket_number IS DISTINCT FROM OLD.ticket_number THEN
    NEW.ticket_number := OLD.ticket_number;
  END IF;
  IF NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
    NEW.agent_id := OLD.agent_id;
  END IF;
  IF NEW.gameweek_id IS DISTINCT FROM OLD.gameweek_id THEN
    NEW.gameweek_id := OLD.gameweek_id;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.protect_entry_scoring_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_entry_scoring_fields_trg ON public.entries;
CREATE TRIGGER protect_entry_scoring_fields_trg
  BEFORE UPDATE ON public.entries
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_entry_scoring_fields();
