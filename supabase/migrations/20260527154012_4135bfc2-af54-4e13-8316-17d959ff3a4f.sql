
CREATE OR REPLACE FUNCTION public.terminal_submit_ticket(_token text, _customer_session_id uuid, _customer_phone text, _player_ids uuid[])
 RETURNS TABLE(entry_id uuid, ticket_number text, credits_remaining integer, players jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  _sess record;
  _cs record;
  _gw record;
  _player_count int;
  _gk_count int;
  _club_count int;
  _wrong_league int;
  _inactive int;
  _eliminated int;
  _nation_over int;
  _over_nation text;
  _nation_limit int;
  _seq int;
  _ticket text;
  _entry_id uuid;
  _stored_players jsonb;
  _is_wc boolean;
BEGIN
  SELECT * INTO _sess FROM public.terminal_session_for_token(_token);
  IF _sess.session_id IS NULL THEN RAISE EXCEPTION 'Terminal session invalid'; END IF;
  IF _sess.locked THEN RAISE EXCEPTION 'Terminal is locked'; END IF;

  SELECT * INTO _cs FROM public.terminal_customer_sessions
    WHERE id = _customer_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer session not found'; END IF;
  IF _cs.device_session_id <> _sess.session_id THEN RAISE EXCEPTION 'Session mismatch'; END IF;
  IF _cs.status <> 'active' THEN RAISE EXCEPTION 'Customer session is not active'; END IF;
  IF _cs.credits_used >= _cs.credits_purchased THEN RAISE EXCEPTION 'No credits remaining'; END IF;

  IF _customer_phone IS NULL OR _customer_phone !~ '^0[789][01]\d{8}$' THEN
    RAISE EXCEPTION 'Invalid Nigerian phone number';
  END IF;

  SELECT * INTO _gw FROM public.gameweeks WHERE id = _cs.gameweek_id;
  IF _gw.status <> 'open' OR _gw.deadline < now() THEN RAISE EXCEPTION 'Gameweek closed'; END IF;

  _is_wc := COALESCE(_gw.is_wc, false);
  _nation_limit := COALESCE(_gw.nation_limit, 1);

  IF array_length(_player_ids, 1) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Exactly 5 players required'; END IF;
  SELECT count(DISTINCT pid) INTO _player_count FROM unnest(_player_ids) pid;
  IF _player_count <> 5 THEN RAISE EXCEPTION 'Duplicate players not allowed'; END IF;

  WITH p AS (
    SELECT pl.* FROM public.players pl WHERE pl.id = ANY(_player_ids)
  )
  SELECT
    count(*) FILTER (WHERE position = 'GK'),
    count(DISTINCT club),
    count(*) FILTER (WHERE league <> _cs.league),
    count(*) FILTER (WHERE NOT COALESCE(is_active, true)),
    count(*) FILTER (WHERE COALESCE(is_eliminated, false))
  INTO _gk_count, _club_count, _wrong_league, _inactive, _eliminated
  FROM p;

  IF (SELECT count(*) FROM public.players WHERE id = ANY(_player_ids)) <> 5 THEN
    RAISE EXCEPTION 'One or more players not found';
  END IF;
  IF _gk_count <> 1 THEN RAISE EXCEPTION 'Exactly 1 goalkeeper required'; END IF;
  IF _wrong_league > 0 THEN RAISE EXCEPTION 'All players must be in % league', _cs.league; END IF;
  IF _inactive > 0 THEN RAISE EXCEPTION 'One or more players are inactive'; END IF;

  IF _is_wc THEN
    IF _eliminated > 0 THEN
      RAISE EXCEPTION 'E7-WC: one or more selected players belong to an eliminated nation';
    END IF;
    -- nation limit check
    SELECT count(*), max(nat) INTO _nation_over, _over_nation FROM (
      SELECT nationality AS nat, count(*) AS c
      FROM public.players
      WHERE id = ANY(_player_ids) AND nationality IS NOT NULL
      GROUP BY nationality
      HAVING count(*) > _nation_limit
    ) s;
    IF _nation_over > 0 THEN
      RAISE EXCEPTION 'E6-WC: Max % players from % allowed this round', _nation_limit, _over_nation;
    END IF;
  ELSE
    IF _club_count <> 5 THEN RAISE EXCEPTION 'Max 1 player per club'; END IF;
  END IF;

  -- Ticket number
  SELECT count(*) + 1 INTO _seq FROM public.entries WHERE gameweek_id = _cs.gameweek_id;
  IF _is_wc THEN
    _ticket := 'WC26-MD' || _gw.gw_number::text || '-' || LPAD(_seq::text, 5, '0');
  ELSE
    _ticket := (CASE WHEN _gw.league = 'EPL' THEN 'EPL' ELSE 'LIG' END)
               || '-GW' || LPAD(_gw.gw_number::text, 2, '0')
               || '-' || LPAD(_seq::text, 5, '0');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
            'id', pl.id, 'name', pl.name, 'club', pl.club,
            'position', pl.position, 'nationality', pl.nationality)
    ORDER BY CASE pl.position WHEN 'GK' THEN 0 WHEN 'DEF' THEN 1 WHEN 'MID' THEN 2 WHEN 'FWD' THEN 3 ELSE 4 END, pl.name)
  INTO _stored_players
  FROM public.players pl WHERE pl.id = ANY(_player_ids);

  INSERT INTO public.entries (
    user_id, agent_id, device_id, gameweek_id, ticket_number, players, total_points,
    customer_phone, receipt_printed, receipt_sms_sent, round_type, match_day_date
  )
  SELECT auth_user_id, _cs.agent_id, _cs.device_uuid, _cs.gameweek_id, _ticket,
         _stored_players, 0, _customer_phone, true, true,
         CASE WHEN _is_wc THEN _gw.round_type ELSE NULL END,
         CASE WHEN _is_wc THEN _gw.match_day_date ELSE NULL END
  FROM public.device_sessions WHERE id = _cs.device_session_id
  RETURNING id INTO _entry_id;

  UPDATE public.terminal_customer_sessions
    SET credits_used = credits_used + 1,
        customer_phone = COALESCE(customer_phone, _customer_phone)
    WHERE id = _customer_session_id;

  RETURN QUERY SELECT _entry_id, _ticket, (_cs.credits_purchased - (_cs.credits_used + 1))::int, _stored_players;
END;
$function$;
