-- Helper function that returns the caller's protected fields without triggering RLS
CREATE OR REPLACE FUNCTION public.get_protected_profile_fields(_user_id uuid)
RETURNS TABLE(wallet_balance numeric, is_suspended boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT wallet_balance, is_suspended FROM public.profiles WHERE id = _user_id
$$;

-- Replace the recursive policy
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;

CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
USING (auth.uid() = id)
WITH CHECK (
  auth.uid() = id
  AND wallet_balance IS NOT DISTINCT FROM (SELECT wallet_balance FROM public.get_protected_profile_fields(auth.uid()))
  AND is_suspended  IS NOT DISTINCT FROM (SELECT is_suspended  FROM public.get_protected_profile_fields(auth.uid()))
);