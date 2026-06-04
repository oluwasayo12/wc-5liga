DROP POLICY IF EXISTS "Authenticated users can register as agent" ON public.agents;
CREATE POLICY "Anyone can register as agent"
  ON public.agents FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND wallet_balance = 0
    AND user_id IS NULL
  );
