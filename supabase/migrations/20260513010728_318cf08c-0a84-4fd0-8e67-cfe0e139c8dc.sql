-- 1. Restrict direct player inserts: agent_id must be NULL (terminal flow inserts via service role and bypasses RLS).
DROP POLICY IF EXISTS "Users can create their own entries" ON public.entries;
CREATE POLICY "Users can create their own entries"
  ON public.entries FOR INSERT
  WITH CHECK (auth.uid() = user_id AND agent_id IS NULL AND device_id IS NULL);

-- 2. Staff SELECT on entries (for admin dashboards / support).
CREATE POLICY "Staff view all entries"
  ON public.entries FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'admin'::app_role));

-- 3. Staff SELECT on scores.
CREATE POLICY "Staff view all scores"
  ON public.scores FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'admin'::app_role));
