-- 1. Column-level lockdown: never expose credential material to API clients.
REVOKE SELECT (pin_hash, pin_salt, fingerprint_hash) ON public.agent_devices FROM anon, authenticated;
REVOKE SELECT (session_token, fingerprint_hash)     ON public.device_sessions FROM anon, authenticated;

-- 2. Remove the two tables from the supabase_realtime publication.
-- LiveTerminals admin view will poll (it already auto-refreshes on tab focus).
ALTER PUBLICATION supabase_realtime DROP TABLE public.device_sessions;
ALTER PUBLICATION supabase_realtime DROP TABLE public.terminal_customer_sessions;
