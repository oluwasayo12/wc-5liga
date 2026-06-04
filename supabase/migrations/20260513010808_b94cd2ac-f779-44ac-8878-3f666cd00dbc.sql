DROP POLICY IF EXISTS "Anyone can register as agent" ON public.agents;
CREATE POLICY "Authenticated users can register as agent"
  ON public.agents FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND wallet_balance = 0
  );
