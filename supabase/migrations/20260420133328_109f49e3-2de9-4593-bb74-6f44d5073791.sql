-- normalisation_log: every per-field resolution decision
CREATE TABLE public.normalisation_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE,
  match_id text NOT NULL,
  gameweek_id uuid REFERENCES public.gameweeks(id) ON DELETE SET NULL,
  field text NOT NULL,
  values_seen jsonb NOT NULL DEFAULT '[]'::jsonb,
  value_chosen jsonb,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_normalisation_log_player_match ON public.normalisation_log(player_id, match_id);
CREATE INDEX idx_normalisation_log_created_at ON public.normalisation_log(created_at DESC);

ALTER TABLE public.normalisation_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff view normalisation log"
  ON public.normalisation_log FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- data_conflicts: flagged disagreements for manual review
CREATE TABLE public.data_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE,
  match_id text NOT NULL,
  gameweek_id uuid REFERENCES public.gameweeks(id) ON DELETE SET NULL,
  field text NOT NULL,
  source_a text NOT NULL,
  value_a jsonb,
  source_b text NOT NULL,
  value_b jsonb,
  status text NOT NULL DEFAULT 'pending',
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_value jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT data_conflicts_status_check CHECK (status IN ('pending', 'resolved', 'dismissed'))
);

CREATE INDEX idx_data_conflicts_status ON public.data_conflicts(status) WHERE status = 'pending';
CREATE INDEX idx_data_conflicts_player_match ON public.data_conflicts(player_id, match_id);
CREATE UNIQUE INDEX idx_data_conflicts_unique_open
  ON public.data_conflicts(player_id, match_id, field)
  WHERE status = 'pending';

ALTER TABLE public.data_conflicts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff view data conflicts"
  ON public.data_conflicts FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Staff resolve data conflicts"
  ON public.data_conflicts FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_data_conflicts_updated_at
  BEFORE UPDATE ON public.data_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();