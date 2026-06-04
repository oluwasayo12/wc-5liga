-- 1. Set search_path on the 4 pgmq helper functions
ALTER FUNCTION public.enqueue_email(text, jsonb) SET search_path = public;
ALTER FUNCTION public.delete_email(text, bigint) SET search_path = public;
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb) SET search_path = public;
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = public;

-- 2. Harden the profiles UPDATE policy with a WITH CHECK that prevents
--    users from changing wallet_balance or is_suspended on their own row.
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;

CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
USING (auth.uid() = id)
WITH CHECK (
  auth.uid() = id
  AND wallet_balance IS NOT DISTINCT FROM (SELECT wallet_balance FROM public.profiles WHERE id = auth.uid())
  AND is_suspended  IS NOT DISTINCT FROM (SELECT is_suspended  FROM public.profiles WHERE id = auth.uid())
);