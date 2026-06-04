
-- 1. Hide sensitive columns on agent_devices from client roles.
REVOKE SELECT ON public.agent_devices FROM anon, authenticated;
GRANT SELECT (
  id, agent_id, device_id, device_name, status,
  licence_fee, licence_start, licence_end,
  last_seen_at, created_at, pin_attempts
) ON public.agent_devices TO anon, authenticated;

-- 2. Hide session_token + fingerprint on device_sessions.
REVOKE SELECT ON public.device_sessions FROM anon, authenticated;
GRANT SELECT (
  id, device_uuid, agent_id, auth_user_id,
  expires_at, ended_at, locked, last_seen_at, created_at
) ON public.device_sessions TO anon, authenticated;

-- 3. Users can view their own prize payments.
CREATE POLICY "Users can view own prize payments"
  ON public.prize_payments
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 4. Public can view matches.
CREATE POLICY "Anyone can view matches"
  ON public.matches
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 5. Public can view player match stats.
CREATE POLICY "Anyone can view player match stats"
  ON public.player_match_stats
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 6. Revoke EXECUTE on internal SECURITY DEFINER functions from API roles.
-- These are only called by edge functions (service role) or by triggers/policies.
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_wallet_balance() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_agent_protected_fields() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_protected_profile_fields(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.deduct_entry_fee(uuid, numeric) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_email(text, bigint) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_topup_wallet(uuid, numeric, text, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_activate_device(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.agent_renew_device(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_force_end_device_session(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_create_session(uuid, uuid, uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_heartbeat(text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_set_locked(text, boolean) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_unlock_with_pin(text, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_end_session(text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_set_pin(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_submit_ticket(text, uuid, text, uuid[]) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_session_for_token(text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_start_customer_session(text, integer, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_end_customer_session(text, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.terminal_verify(text, text, text, text) FROM anon, authenticated;
-- claim_agent_account and agent_update_device are called from the frontend; keep EXECUTE.
