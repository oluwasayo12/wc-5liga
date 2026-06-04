-- Per-device PIN + lockout + fingerprint
ALTER TABLE public.agent_devices
  ADD COLUMN IF NOT EXISTS pin_hash text,
  ADD COLUMN IF NOT EXISTS pin_salt text,
  ADD COLUMN IF NOT EXISTS pin_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS fingerprint_hash text;

-- Device sessions (anonymous-auth backed)
CREATE TABLE IF NOT EXISTS public.device_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_uuid uuid NOT NULL REFERENCES public.agent_devices(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  auth_user_id uuid,                  -- the anonymous auth user attached to this terminal
  session_token text NOT NULL UNIQUE, -- random opaque token stored in localStorage
  fingerprint_hash text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  locked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '12 hours'),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_sessions_token ON public.device_sessions(session_token) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_device_sessions_device ON public.device_sessions(device_uuid);

ALTER TABLE public.device_sessions ENABLE ROW LEVEL SECURITY;

-- Only service role manipulates these. Agents (dashboard owners) may view their own.
CREATE POLICY "Agents view own device sessions"
ON public.device_sessions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.agents a WHERE a.id = device_sessions.agent_id AND a.user_id = auth.uid()));

CREATE POLICY "Staff view all device sessions"
ON public.device_sessions FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- ===== RPCs (all SECURITY DEFINER, called from edge function w/ service role) =====

-- Hash helper using pgcrypto
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.terminal_set_pin(_device_uuid uuid, _pin text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  _salt text;
  _hash text;
BEGIN
  IF _pin !~ '^[0-9]{4}$' THEN RAISE EXCEPTION 'PIN must be 4 digits'; END IF;
  _salt := encode(gen_random_bytes(16), 'hex');
  _hash := encode(digest(_salt || _pin, 'sha256'), 'hex');
  UPDATE public.agent_devices
    SET pin_hash = _hash, pin_salt = _salt, pin_attempts = 0, pin_locked_until = NULL
    WHERE id = _device_uuid;
END;
$$;

-- Returns: ok bool, reason text, device_uuid uuid, agent_id uuid, agent_code text, business_name text,
--          needs_pin_setup bool, locked_until timestamptz, attempts_left int, wallet_balance numeric
CREATE OR REPLACE FUNCTION public.terminal_verify(
  _agent_code text, _device_id text, _pin text, _fingerprint text
)
RETURNS TABLE(
  ok boolean, reason text,
  device_uuid uuid, agent_id uuid, agent_code text, business_name text,
  needs_pin_setup boolean, locked_until timestamptz, attempts_left integer,
  wallet_balance numeric, fingerprint_changed boolean
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  _agent record;
  _dev record;
  _hash text;
  _max_attempts constant int := 5;
BEGIN
  SELECT * INTO _agent FROM public.agents WHERE agents.agent_code = _agent_code LIMIT 1;
  IF NOT FOUND OR _agent.status <> 'active' THEN
    RETURN QUERY SELECT false, 'Agent account not found or inactive', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, NULL::timestamptz, 0, NULL::numeric, false;
    RETURN;
  END IF;

  SELECT * INTO _dev FROM public.agent_devices d
    WHERE d.device_id = _device_id AND d.agent_id = _agent.id LIMIT 1;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'Device ID not registered to this agent', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, NULL::timestamptz, 0, NULL::numeric, false;
    RETURN;
  END IF;

  IF _dev.status = 'suspended' THEN
    RETURN QUERY SELECT false, 'This device has been suspended. Contact 5Liga support.', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, NULL::timestamptz, 0, NULL::numeric, false;
    RETURN;
  END IF;

  IF _dev.status <> 'active' OR _dev.licence_end IS NULL OR _dev.licence_end < CURRENT_DATE THEN
    RETURN QUERY SELECT false, 'Device licence expired. Please renew via your Agent Dashboard.', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, NULL::timestamptz, 0, NULL::numeric, false;
    RETURN;
  END IF;

  -- Locked out?
  IF _dev.pin_locked_until IS NOT NULL AND _dev.pin_locked_until > now() THEN
    RETURN QUERY SELECT false, 'Terminal locked. Try again later.', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, _dev.pin_locked_until, 0, NULL::numeric, false;
    RETURN;
  END IF;

  -- First-time setup
  IF _dev.pin_hash IS NULL THEN
    RETURN QUERY SELECT true, 'pin_setup_required'::text, _dev.id, _agent.id, _agent.agent_code, _agent.business_name,
      true, NULL::timestamptz, _max_attempts, _agent.wallet_balance,
      (_dev.fingerprint_hash IS NOT NULL AND _dev.fingerprint_hash <> _fingerprint);
    RETURN;
  END IF;

  -- Verify PIN
  _hash := encode(digest(COALESCE(_dev.pin_salt, '') || _pin, 'sha256'), 'hex');
  IF _hash <> _dev.pin_hash THEN
    UPDATE public.agent_devices
      SET pin_attempts = pin_attempts + 1,
          pin_locked_until = CASE WHEN pin_attempts + 1 >= _max_attempts THEN now() + interval '30 minutes' ELSE pin_locked_until END
      WHERE id = _dev.id;
    RETURN QUERY SELECT false, 'Incorrect PIN', NULL::uuid, NULL::uuid, NULL::text, NULL::text, false, NULL::timestamptz, GREATEST(_max_attempts - (_dev.pin_attempts + 1), 0), NULL::numeric, false;
    RETURN;
  END IF;

  -- Success: reset attempts, update last_seen + fingerprint
  UPDATE public.agent_devices
    SET pin_attempts = 0, pin_locked_until = NULL,
        last_seen_at = now(),
        fingerprint_hash = _fingerprint
    WHERE id = _dev.id;

  RETURN QUERY SELECT true, 'ok'::text, _dev.id, _agent.id, _agent.agent_code, _agent.business_name,
    false, NULL::timestamptz, _max_attempts, _agent.wallet_balance,
    (_dev.fingerprint_hash IS NOT NULL AND _dev.fingerprint_hash <> _fingerprint);
END;
$$;

-- Create or refresh a session row for an authenticated terminal
CREATE OR REPLACE FUNCTION public.terminal_create_session(
  _device_uuid uuid, _agent_id uuid, _auth_user_id uuid, _fingerprint text
)
RETURNS TABLE(session_token text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  _token text := encode(gen_random_bytes(32), 'hex');
  _exp timestamptz := now() + interval '12 hours';
BEGIN
  INSERT INTO public.device_sessions (device_uuid, agent_id, auth_user_id, session_token, fingerprint_hash, expires_at)
  VALUES (_device_uuid, _agent_id, _auth_user_id, _token, _fingerprint, _exp);
  RETURN QUERY SELECT _token, _exp;
END;
$$;

-- Heartbeat: validates token, returns session + agent state. Locks if wallet = 0.
CREATE OR REPLACE FUNCTION public.terminal_heartbeat(_token text)
RETURNS TABLE(
  ok boolean, reason text,
  device_uuid uuid, agent_id uuid, agent_code text, business_name text,
  device_id text, wallet_balance numeric, locked boolean, licence_end date
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _s record;
  _a record;
  _d record;
BEGIN
  SELECT * INTO _s FROM public.device_sessions WHERE session_token = _token AND ended_at IS NULL;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'session_invalid'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::numeric, false, NULL::date;
    RETURN;
  END IF;
  IF _s.expires_at < now() THEN
    UPDATE public.device_sessions SET ended_at = now() WHERE id = _s.id;
    RETURN QUERY SELECT false, 'session_expired'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::numeric, false, NULL::date;
    RETURN;
  END IF;

  SELECT * INTO _a FROM public.agents WHERE id = _s.agent_id;
  SELECT * INTO _d FROM public.agent_devices WHERE id = _s.device_uuid;

  -- Auto-lock if wallet zero
  IF _a.wallet_balance <= 0 AND NOT _s.locked THEN
    UPDATE public.device_sessions SET locked = true WHERE id = _s.id;
    _s.locked := true;
  END IF;

  UPDATE public.device_sessions SET last_seen_at = now() WHERE id = _s.id;

  RETURN QUERY SELECT true, 'ok'::text, _d.id, _a.id, _a.agent_code, _a.business_name,
    _d.device_id, _a.wallet_balance, _s.locked, _d.licence_end;
END;
$$;

CREATE OR REPLACE FUNCTION public.terminal_set_locked(_token text, _locked boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.device_sessions SET locked = _locked WHERE session_token = _token AND ended_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.terminal_unlock_with_pin(_token text, _pin text)
RETURNS TABLE(ok boolean, reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  _s record;
  _d record;
  _hash text;
BEGIN
  SELECT * INTO _s FROM public.device_sessions WHERE session_token = _token AND ended_at IS NULL;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'session_invalid'::text; RETURN; END IF;
  SELECT * INTO _d FROM public.agent_devices WHERE id = _s.device_uuid;
  IF _d.pin_hash IS NULL THEN RETURN QUERY SELECT false, 'no_pin'::text; RETURN; END IF;
  _hash := encode(digest(COALESCE(_d.pin_salt,'') || _pin, 'sha256'), 'hex');
  IF _hash <> _d.pin_hash THEN RETURN QUERY SELECT false, 'Incorrect PIN'::text; RETURN; END IF;
  UPDATE public.device_sessions SET locked = false, last_seen_at = now() WHERE id = _s.id;
  RETURN QUERY SELECT true, 'ok'::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.terminal_end_session(_token text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.device_sessions SET ended_at = now() WHERE session_token = _token AND ended_at IS NULL;
END;
$$;