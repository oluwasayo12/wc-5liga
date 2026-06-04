
-- Gameweeks: admin write access
CREATE POLICY "Admins can insert gameweeks"
  ON public.gameweeks FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update gameweeks"
  ON public.gameweeks FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete gameweeks"
  ON public.gameweeks FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'));

-- Players: admin write access
CREATE POLICY "Admins can insert players"
  ON public.players FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update players"
  ON public.players FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete players"
  ON public.players FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'));

-- Scores: admin write access for scoring engine
CREATE POLICY "Admins can insert scores"
  ON public.scores FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update scores"
  ON public.scores FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
