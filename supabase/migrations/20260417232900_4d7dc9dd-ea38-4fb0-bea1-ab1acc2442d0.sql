-- Force-end a device session (super_admin only) with auto-refund of any active customer credits
CREATE OR REPLACE FUNCTION public.admin_force_end_device_session(_session_id uuid)
RETURNS TABLE(refunded numeric, agent_new_balance numeric, customer_session_ended boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _s record;
  _cs record;
  _entry_cost numeric;
  _unused int;
  _refund numeric := 0;
  _new_balance numeric;
  _ended_cs boolean := false;
BEGIN
  -- Authorization: super_admin only
  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Only super admins can force-end terminal sessions';
  END IF;

  SELECT * INTO _s FROM public.device_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _s.ended_at IS NOT NULL THEN
    RETURN QUERY SELECT 0::numeric, (SELECT wallet_balance FROM public.agents WHERE id = _s.agent_id), false;
    RETURN;
  END IF;

  -- Refund any active customer session on this device session
  SELECT * INTO _cs FROM public.terminal_customer_sessions
    WHERE device_session_id = _s.id AND status = 'active'
    ORDER BY created_at DESC LIMIT 1
    FOR UPDATE;

  IF FOUND THEN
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
              'Admin force-end refund: ' || _unused || ' unused credit(s)');
    END IF;
    UPDATE public.terminal_customer_sessions
      SET status = CASE WHEN credits_used > 0 THEN 'completed' ELSE 'cancelled' END,
          amount_refunded = _refund,
          ended_at = now()
      WHERE id = _cs.id;
    _ended_cs := true;
  END IF;

  -- End the device session
  UPDATE public.device_sessions
    SET ended_at = now(), locked = true
    WHERE id = _s.id;

  IF _new_balance IS NULL THEN
    SELECT wallet_balance INTO _new_balance FROM public.agents WHERE id = _s.agent_id;
  END IF;

  RETURN QUERY SELECT _refund, _new_balance, _ended_cs;
END;
$$;

-- Enable realtime on device_sessions and terminal_customer_sessions
ALTER TABLE public.device_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.terminal_customer_sessions REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_sessions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.terminal_customer_sessions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
