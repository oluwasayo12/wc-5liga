-- 1. claim_agent_account: links agents.user_id and grants 'agent' role on first login
CREATE OR REPLACE FUNCTION public.claim_agent_account(_phone text)
RETURNS TABLE (agent_id uuid, status text, claimed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _agent record;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO _agent FROM public.agents WHERE phone = _phone LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No agent found for this phone';
  END IF;

  -- Already linked to this user — return existing
  IF _agent.user_id = _uid THEN
    RETURN QUERY SELECT _agent.id, _agent.status, false;
    RETURN;
  END IF;

  IF _agent.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'This agent account is already linked to another login';
  END IF;

  IF _agent.status <> 'active' THEN
    RAISE EXCEPTION 'Agent account is not active';
  END IF;

  -- Link
  UPDATE public.agents SET user_id = _uid WHERE id = _agent.id;

  -- Grant 'agent' role (idempotent)
  INSERT INTO public.user_roles (user_id, role)
  VALUES (_uid, 'agent'::app_role)
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT _agent.id, _agent.status, true;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_agent_account(text) FROM public;
GRANT EXECUTE ON FUNCTION public.claim_agent_account(text) TO authenticated;

-- 2. agent_topup_wallet: credit + log txn (server-only via service_role)
CREATE OR REPLACE FUNCTION public.agent_topup_wallet(
  _agent_id uuid, _amount numeric, _reference text DEFAULT NULL, _description text DEFAULT 'Wallet top-up'
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _new_balance numeric;
BEGIN
  IF _amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;

  UPDATE public.agents
    SET wallet_balance = wallet_balance + _amount
    WHERE id = _agent_id
    RETURNING wallet_balance INTO _new_balance;

  IF NOT FOUND THEN RAISE EXCEPTION 'Agent not found'; END IF;

  INSERT INTO public.agent_wallet_transactions (agent_id, type, amount, balance_after, reference, description)
  VALUES (_agent_id, 'topup', _amount, _new_balance, _reference, _description);

  RETURN _new_balance;
END;
$$;

-- Only callable via service_role; agent dashboard goes through the edge function
REVOKE ALL ON FUNCTION public.agent_topup_wallet(uuid, numeric, text, text) FROM public;

-- 3. agent_activate_device: atomic deduct + create device row
CREATE OR REPLACE FUNCTION public.agent_activate_device(
  _agent_id uuid, _device_name text
)
RETURNS TABLE (device_id text, licence_end date, new_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _fee numeric;
  _agent_code text;
  _balance numeric;
  _new_balance numeric;
  _seq integer;
  _suffix text;
  _device_id text;
  _licence_end date := (CURRENT_DATE + INTERVAL '365 days')::date;
BEGIN
  -- Fetch pricing
  SELECT device_licence_annual INTO _fee FROM public.agent_pricing ORDER BY updated_at DESC LIMIT 1;
  IF _fee IS NULL THEN _fee := 15000; END IF;

  -- Lock + read agent
  SELECT agent_code, wallet_balance INTO _agent_code, _balance
    FROM public.agents WHERE id = _agent_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agent not found'; END IF;
  IF _agent_code IS NULL THEN RAISE EXCEPTION 'Agent has no agent_code yet'; END IF;
  IF _balance < _fee THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;

  -- Deduct
  UPDATE public.agents SET wallet_balance = wallet_balance - _fee
    WHERE id = _agent_id RETURNING wallet_balance INTO _new_balance;

  -- Generate device ID: DEV-{last 4 of agent_code}-{3-digit seq}
  _suffix := RIGHT(REPLACE(_agent_code, 'AGT-', ''), 4);
  SELECT COALESCE(MAX(CAST(SPLIT_PART(d.device_id, '-', 3) AS INTEGER)), 0) + 1
    INTO _seq FROM public.agent_devices d WHERE d.agent_id = _agent_id;
  _device_id := 'DEV-' || _suffix || '-' || LPAD(_seq::text, 3, '0');

  -- Insert device
  INSERT INTO public.agent_devices (agent_id, device_id, device_name, licence_start, licence_end, licence_fee, status)
  VALUES (_agent_id, _device_id, _device_name, CURRENT_DATE, _licence_end, _fee, 'active');

  -- Log txn
  INSERT INTO public.agent_wallet_transactions (agent_id, type, amount, balance_after, reference, description)
  VALUES (_agent_id, 'licence_fee', -_fee, _new_balance, _device_id, 'Device licence: ' || _device_name);

  RETURN QUERY SELECT _device_id, _licence_end, _new_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.agent_activate_device(uuid, text) FROM public;

-- 4. agent_renew_device: extend licence by 365 days, deduct fee
CREATE OR REPLACE FUNCTION public.agent_renew_device(_device_uuid uuid)
RETURNS TABLE (licence_end date, new_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _agent_id uuid;
  _device_id text;
  _device_name text;
  _fee numeric;
  _balance numeric;
  _new_balance numeric;
  _current_end date;
  _new_end date;
BEGIN
  SELECT device_licence_annual INTO _fee FROM public.agent_pricing ORDER BY updated_at DESC LIMIT 1;
  IF _fee IS NULL THEN _fee := 15000; END IF;

  SELECT d.agent_id, d.device_id, d.device_name, d.licence_end
    INTO _agent_id, _device_id, _device_name, _current_end
    FROM public.agent_devices d WHERE d.id = _device_uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device not found'; END IF;

  SELECT wallet_balance INTO _balance FROM public.agents WHERE id = _agent_id FOR UPDATE;
  IF _balance < _fee THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;

  -- Renew from later of today or current end
  _new_end := (GREATEST(COALESCE(_current_end, CURRENT_DATE), CURRENT_DATE) + INTERVAL '365 days')::date;

  UPDATE public.agents SET wallet_balance = wallet_balance - _fee
    WHERE id = _agent_id RETURNING wallet_balance INTO _new_balance;

  UPDATE public.agent_devices
    SET licence_end = _new_end, status = 'active', licence_fee = _fee
    WHERE id = _device_uuid;

  INSERT INTO public.agent_wallet_transactions (agent_id, type, amount, balance_after, reference, description)
  VALUES (_agent_id, 'licence_fee', -_fee, _new_balance, _device_id, 'Device renewal: ' || COALESCE(_device_name, _device_id));

  RETURN QUERY SELECT _new_end, _new_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.agent_renew_device(uuid) FROM public;

-- 5. agent_set_device_status: agent can suspend/reactivate own devices, edit name
CREATE OR REPLACE FUNCTION public.agent_update_device(
  _device_uuid uuid, _new_status text DEFAULT NULL, _new_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _agent_owner uuid;
BEGIN
  SELECT a.user_id INTO _agent_owner
    FROM public.agent_devices d JOIN public.agents a ON a.id = d.agent_id
    WHERE d.id = _device_uuid;
  IF _agent_owner IS NULL OR _agent_owner <> auth.uid() THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  IF _new_status IS NOT NULL THEN
    IF _new_status NOT IN ('active', 'suspended') THEN
      RAISE EXCEPTION 'Status must be active or suspended';
    END IF;
    UPDATE public.agent_devices SET status = _new_status WHERE id = _device_uuid;
  END IF;
  IF _new_name IS NOT NULL THEN
    UPDATE public.agent_devices SET device_name = _new_name WHERE id = _device_uuid;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.agent_update_device(uuid, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.agent_update_device(uuid, text, text) TO authenticated;

-- Allow agents to read pricing already covered by 'Anyone can view pricing' policy
