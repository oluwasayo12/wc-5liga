ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.prize_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gameweek_id uuid NOT NULL REFERENCES public.gameweeks(id),
  entry_id uuid NOT NULL REFERENCES public.entries(id),
  user_id uuid NOT NULL,
  rank integer NOT NULL,
  prize_amount numeric NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.prize_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage prize payments" ON public.prize_payments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));