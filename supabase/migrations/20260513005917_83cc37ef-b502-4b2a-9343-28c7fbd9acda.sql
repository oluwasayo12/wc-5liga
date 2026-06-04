-- 1. Lock down wallet_transactions: only service_role may insert.
DROP POLICY IF EXISTS "System can insert transactions" ON public.wallet_transactions;
CREATE POLICY "Service role inserts wallet transactions"
  ON public.wallet_transactions FOR INSERT TO service_role
  WITH CHECK (true);

-- 2. Tighten entries UPDATE: WITH CHECK preventing writes to scoring/identity columns.
CREATE OR REPLACE FUNCTION public.get_entry_protected_fields(_entry_id uuid)
RETURNS TABLE(total_points integer, rank integer, players jsonb, ticket_number text, agent_id uuid, gameweek_id uuid, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT total_points, rank, players, ticket_number, agent_id, gameweek_id, user_id
  FROM public.entries WHERE id = _entry_id
$$;
REVOKE EXECUTE ON FUNCTION public.get_entry_protected_fields(uuid) FROM anon, authenticated;

DROP POLICY IF EXISTS "Users can update their own entries" ON public.entries;
CREATE POLICY "Users can update their own entries"
  ON public.entries FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND NOT (total_points  IS DISTINCT FROM (SELECT p.total_points  FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (rank          IS DISTINCT FROM (SELECT p.rank          FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (players       IS DISTINCT FROM (SELECT p.players       FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (ticket_number IS DISTINCT FROM (SELECT p.ticket_number FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (agent_id      IS DISTINCT FROM (SELECT p.agent_id      FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (gameweek_id   IS DISTINCT FROM (SELECT p.gameweek_id   FROM public.get_entry_protected_fields(entries.id) p))
    AND NOT (user_id       IS DISTINCT FROM (SELECT p.user_id       FROM public.get_entry_protected_fields(entries.id) p))
  );

-- 3. Tighten agents UPDATE: WITH CHECK preventing writes to wallet/status/code/user_id.
CREATE OR REPLACE FUNCTION public.get_agent_protected_fields(_agent_id uuid)
RETURNS TABLE(wallet_balance numeric, status text, agent_code text, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT wallet_balance, status, agent_code, user_id FROM public.agents WHERE id = _agent_id
$$;
REVOKE EXECUTE ON FUNCTION public.get_agent_protected_fields(uuid) FROM anon, authenticated;

DROP POLICY IF EXISTS "Agents update own record" ON public.agents;
CREATE POLICY "Agents update own record"
  ON public.agents FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND NOT (wallet_balance IS DISTINCT FROM (SELECT p.wallet_balance FROM public.get_agent_protected_fields(agents.id) p))
    AND NOT (status         IS DISTINCT FROM (SELECT p.status         FROM public.get_agent_protected_fields(agents.id) p))
    AND NOT (agent_code     IS DISTINCT FROM (SELECT p.agent_code     FROM public.get_agent_protected_fields(agents.id) p))
    AND NOT (user_id        IS DISTINCT FROM (SELECT p.user_id        FROM public.get_agent_protected_fields(agents.id) p))
  );

-- 4. Revoke EXECUTE on internal SECURITY DEFINER functions from anon/authenticated.
-- These are trigger functions or service-role-only RPCs invoked by edge functions.
REVOKE EXECUTE ON FUNCTION public.set_updated_at()                                    FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_wallet_balance()                            FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_agent_protected_fields()                    FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_entry_scoring_fields()                      FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()                                   FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_email(text, bigint)                          FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_email(text, jsonb)                          FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer)            FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb)              FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_set_pin(uuid, text)                        FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_create_session(uuid, uuid, uuid, text)     FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_set_locked(text, boolean)                  FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_session_for_token(text)                    FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_end_session(text)                          FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_unlock_with_pin(text, text)                FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_verify(text, text, text, text)             FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_heartbeat(text)                            FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_start_customer_session(text, integer, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_submit_ticket(text, uuid, text, uuid[])    FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_end_customer_session(text, uuid)           FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_activate_device(uuid, text)                   FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_renew_device(uuid)                            FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_topup_wallet(uuid, numeric, text, text)       FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_force_end_device_session(uuid)                FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.deduct_entry_fee(uuid, numeric)                     FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_protected_profile_fields(uuid)                  FROM anon, authenticated;
