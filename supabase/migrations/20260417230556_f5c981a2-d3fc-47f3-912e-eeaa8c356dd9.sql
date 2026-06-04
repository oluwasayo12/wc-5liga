-- ===== terminal_customer_sessions =====
CREATE TABLE IF NOT EXISTS public.terminal_customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_session_id uuid NOT NULL REFERENCES public.device_sessions(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  device_uuid uuid NOT NULL REFERENCES public.agent_devices(id) ON DELETE CASCADE,
  gameweek_id uuid NOT NULL REFERENCES public.gameweeks(id),
  league text NOT NULL,
  credits_purchased integer NOT NULL CHECK (credits_purchased BETWEEN 1 AND 10),
  credits_used integer NOT NULL DEFAULT 0,
  amount_charged numeric NOT NULL,                 -- credits_purchased * entry_cost
  amount_refunded numeric NOT NULL DEFAULT 0,
  customer_phone text,                             -- captured at step 1
  status text NOT NULL DEFAULT 'active',           -- active | completed | cancelled
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_term_cust_sess_active ON public.terminal_customer_sessions(device_session_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_term_cust_sess_agent ON public.terminal_customer_sessions(agent_id);

ALTER TABLE public.terminal_customer_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agents view own customer sessions"
ON public.terminal_customer_sessions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.agents a WHERE a.id = terminal_customer_sessions.agent_id AND a.user_id = auth.uid()));

CREATE POLICY "Staff view all customer sessions"
ON public.terminal_customer_sessions FOR SELECT TO authenticated
USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));

-- Make ticket numbers unique per gameweek
CREATE UNIQUE INDEX IF NOT EXISTS uniq_entries_ticket_per_gw
  ON public.entries(gameweek_id, ticket_number) WHERE ticket_number IS NOT NULL;

-- Helper: validate a terminal device session token; returns NULL device_uuid if invalid.
CREATE OR REPLACE FUNCTION public.terminal_session_for_token(_token text)
RETURNS TABLE(session_id uuid, device_uuid uuid, agent_id uuid, locked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id, device_uuid, agent_id, locked
  FROM public.device_sessions
  WHERE session_token = _token AND ended_at IS NULL AND expires_at > now();
$$;

-- ===== Start customer session: pre-charge wallet =====
CREATE OR REPLACE FUNCTION public.terminal_start_customer_session(
  _token text, _credits integer, _gameweek_id uuid
)
RETURNS TABLE(customer_session_id uuid, amount_charged numeric, new_balance numeric, league text, gw_number integer, deadline timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sess record;
  _entry_cost numeric;
  _gw record;
  _agent_id uuid;
  _device_uuid uuid;
  _amount numeric;
  _new_balance numeric;
  _new_id uuid;
BEGIN
  IF _credits < 1 OR _credits > 10 THEN RAISE EXCEPTION 'Credits must be 1-10'; END IF;

  SELECT * INTO _sess FROM public.terminal_session_for_token(_token);
  IF _sess.session_id IS NULL THEN RAISE EXCEPTION 'Terminal session invalid or expired'; END IF;
  IF _sess.locked THEN RAISE EXCEPTION 'Terminal is locked'; END IF;
  _agent_id := _sess.agent_id;
  _device_uuid := _sess.device_uuid;

  SELECT * INTO _gw FROM public.gameweeks WHERE id = _gameweek_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gameweek not found'; END IF;
  IF _gw.status <> 'open' THEN RAISE EXCEPTION 'Gameweek is closed'; END IF;
  IF _gw.deadline < now() THEN RAISE EXCEPTION 'Gameweek deadline has passed'; END IF;

  SELECT entry_cost INTO _entry_cost FROM public.agent_pricing ORDER BY updated_at DESC LIMIT 1;
  IF _entry_cost IS NULL THEN _entry_cost := 100; END IF;
  _amount := _entry_cost * _credits;

  -- Lock + deduct
  PERFORM 1 FROM public.agents WHERE id = _agent_id FOR UPDATE;
  UPDATE public.agents SET wallet_balance = wallet_balance - _amount
    WHERE id = _agent_id AND wallet_balance >= _amount
    RETURNING wallet_balance INTO _new_balance;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;

  INSERT INTO public.agent_wallet_transactions (agent_id, type, amount, balance_after, description)
  VALUES (_agent_id, 'entry_debit', -_amount, _new_balance,
          'Customer session: ' || _credits || ' credit(s) @ ' || _entry_cost);

  INSERT INTO public.terminal_customer_sessions
    (device_session_id, agent_id, device_uuid, gameweek_id, league, credits_purchased, amount_charged)
  VALUES (_sess.session_id, _agent_id, _device_uuid, _gameweek_id, _gw.league, _credits, _amount)
  RETURNING id INTO _new_id;

  RETURN QUERY SELECT _new_id, _amount, _new_balance, _gw.league, _gw.gw_number, _gw.deadline;
END;
$$;

-- ===== Submit one ticket inside a customer session =====
CREATE OR REPLACE FUNCTION public.terminal_submit_ticket(
  _token text,
  _customer_session_id uuid,
  _customer_phone text,
  _player_ids uuid[]
)
RETURNS TABLE(entry_id uuid, ticket_number text, credits_remaining integer, players jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sess record;
  _cs record;
  _gw record;
  _player_count int;
  _gk_count int;
  _club_count int;
  _wrong_league int;
  _inactive int;
  _seq int;
  _ticket text;
  _entry_id uuid;
  _stored_players jsonb;
BEGIN
  -- Validate device session
  SELECT * INTO _sess FROM public.terminal_session_for_token(_token);
  IF _sess.session_id IS NULL THEN RAISE EXCEPTION 'Terminal session invalid'; END IF;
  IF _sess.locked THEN RAISE EXCEPTION 'Terminal is locked'; END IF;

  -- Validate customer session belongs to this device session
  SELECT * INTO _cs FROM public.terminal_customer_sessions
    WHERE id = _customer_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer session not found'; END IF;
  IF _cs.device_session_id <> _sess.session_id THEN RAISE EXCEPTION 'Session mismatch'; END IF;
  IF _cs.status <> 'active' THEN RAISE EXCEPTION 'Customer session is not active'; END IF;
  IF _cs.credits_used >= _cs.credits_purchased THEN RAISE EXCEPTION 'No credits remaining'; END IF;

  -- Phone format
  IF _customer_phone IS NULL OR _customer_phone !~ '^0[789][01]\d{8}$' THEN
    RAISE EXCEPTION 'Invalid Nigerian phone number';
  END IF;

  -- Gameweek still open
  SELECT * INTO _gw FROM public.gameweeks WHERE id = _cs.gameweek_id;
  IF _gw.status <> 'open' OR _gw.deadline < now() THEN RAISE EXCEPTION 'Gameweek closed'; END IF;

  -- Validate exactly 5 distinct players
  IF array_length(_player_ids, 1) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Exactly 5 players required'; END IF;
  SELECT count(DISTINCT pid) INTO _player_count FROM unnest(_player_ids) pid;
  IF _player_count <> 5 THEN RAISE EXCEPTION 'Duplicate players not allowed'; END IF;

  -- Pull players
  WITH p AS (
    SELECT pl.* FROM public.players pl WHERE pl.id = ANY(_player_ids)
  )
  SELECT
    count(*) FILTER (WHERE position = 'GK'),
    count(DISTINCT club),
    count(*) FILTER (WHERE league <> _cs.league),
    count(*) FILTER (WHERE NOT COALESCE(is_active, true))
  INTO _gk_count, _club_count, _wrong_league, _inactive
  FROM p;

  IF (SELECT count(*) FROM public.players WHERE id = ANY(_player_ids)) <> 5 THEN
    RAISE EXCEPTION 'One or more players not found';
  END IF;
  IF _gk_count <> 1 THEN RAISE EXCEPTION 'Exactly 1 goalkeeper required'; END IF;
  IF _club_count <> 5 THEN RAISE EXCEPTION 'Max 1 player per club'; END IF;
  IF _wrong_league > 0 THEN RAISE EXCEPTION 'All players must be in % league', _cs.league; END IF;
  IF _inactive > 0 THEN RAISE EXCEPTION 'One or more players are inactive'; END IF;

  -- Generate ticket number EPL-GW32-00847
  SELECT count(*) + 1 INTO _seq FROM public.entries WHERE gameweek_id = _cs.gameweek_id;
  _ticket := (CASE WHEN _gw.league = 'EPL' THEN 'EPL' ELSE 'LIG' END)
             || '-GW' || LPAD(_gw.gw_number::text, 2, '0')
             || '-' || LPAD(_seq::text, 5, '0');

  -- Build stored players jsonb (id/name/club/position) ordered by GK first then DEF/MID/FWD/etc
  SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'club', pl.club, 'position', pl.position)
    ORDER BY CASE pl.position WHEN 'GK' THEN 0 WHEN 'DEF' THEN 1 WHEN 'MID' THEN 2 WHEN 'FWD' THEN 3 ELSE 4 END, pl.name)
  INTO _stored_players
  FROM public.players pl WHERE pl.id = ANY(_player_ids);

  -- Insert entry tagged with agent + device + customer + a synthetic user_id (the device's auth user)
  INSERT INTO public.entries (
    user_id, agent_id, device_id, gameweek_id, ticket_number, players, total_points, customer_phone, receipt_printed, receipt_sms_sent
  )
  SELECT auth_user_id, _cs.agent_id, _cs.device_uuid, _cs.gameweek_id, _ticket, _stored_players, 0, _customer_phone, true, true
  FROM public.device_sessions WHERE id = _cs.device_session_id
  RETURNING id INTO _entry_id;

  -- Decrement credits + remember phone
  UPDATE public.terminal_customer_sessions
    SET credits_used = credits_used + 1,
        customer_phone = COALESCE(customer_phone, _customer_phone)
    WHERE id = _customer_session_id;

  RETURN QUERY SELECT _entry_id, _ticket, (_cs.credits_purchased - (_cs.credits_used + 1))::int, _stored_players;
END;
$$;

-- ===== End customer session: refund unused credits =====
CREATE OR REPLACE FUNCTION public.terminal_end_customer_session(_token text, _customer_session_id uuid)
RETURNS TABLE(refunded numeric, new_balance numeric, credits_used integer, credits_purchased integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sess record;
  _cs record;
  _entry_cost numeric;
  _unused int;
  _refund numeric := 0;
  _new_balance numeric;
BEGIN
  SELECT * INTO _sess FROM public.terminal_session_for_token(_token);
  IF _sess.session_id IS NULL THEN RAISE EXCEPTION 'Terminal session invalid'; END IF;

  SELECT * INTO _cs FROM public.terminal_customer_sessions WHERE id = _customer_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer session not found'; END IF;
  IF _cs.device_session_id <> _sess.session_id THEN RAISE EXCEPTION 'Session mismatch'; END IF;
  IF _cs.status <> 'active' THEN
    RETURN QUERY SELECT _cs.amount_refunded, (SELECT wallet_balance FROM public.agents WHERE id = _cs.agent_id), _cs.credits_used, _cs.credits_purchased;
    RETURN;
  END IF;

  _unused := GREATEST(_cs.credits_purchased - _cs.credits_used, 0);
  IF _unused > 0 THEN
    SELECT entry_cost INTO _entry_cost FROM public.agent_pricing ORDER BY updated_at DESC LIMIT 1;
    IF _entry_cost IS NULL THEN _entry_cost := 100; END IF;
    _refund := _entry_cost * _unused;

    PERFORM 1 FROM public.agents WHERE id = _cs.agent_id FOR UPDATE;
    UPDATE public.agents SET wallet_balance = wallet_balance + _refund
      WHERE id = _cs.agent_id RETURNING wallet_balance INTO _new_balance;

    INSERT INTO public.agent_wallet_transactions (agent_id, type, amount, balance_after, description)
    VALUES (_cs.agent_id, 'refund', _refund, _new_balance,
            'Refund: ' || _unused || ' unused credit(s)');
  ELSE
    SELECT wallet_balance INTO _new_balance FROM public.agents WHERE id = _cs.agent_id;
  END IF;

  UPDATE public.terminal_customer_sessions
    SET status = CASE WHEN credits_used > 0 THEN 'completed' ELSE 'cancelled' END,
        amount_refunded = _refund,
        ended_at = now()
    WHERE id = _customer_session_id;

  RETURN QUERY SELECT _refund, _new_balance, _cs.credits_used, _cs.credits_purchased;
END;
$$;