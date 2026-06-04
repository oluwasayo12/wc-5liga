CREATE TABLE public.pipeline_force_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  match_id text,
  gameweek_id uuid REFERENCES public.gameweeks(id) ON DELETE SET NULL,
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  picked_up_at timestamptz,
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'pending',
  error_message text,
  CONSTRAINT pipeline_force_actions_action_check
    CHECK (action IN ('collect_match', 'score_gameweek')),
  CONSTRAINT pipeline_force_actions_status_check
    CHECK (status IN ('pending', 'running', 'done', 'failed'))
);

CREATE INDEX idx_pipeline_force_actions_pending
  ON public.pipeline_force_actions(requested_at)
  WHERE status = 'pending';

ALTER TABLE public.pipeline_force_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff view force actions"
  ON public.pipeline_force_actions FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Staff insert force actions"
  ON public.pipeline_force_actions FOR INSERT TO authenticated
  WITH CHECK (
    (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
    AND requested_by = auth.uid()
  );

-- Seed a 'pipeline' permission section so the role-permissions UI can grant access.
INSERT INTO public.role_permissions (role_name, section, can_view, can_create, can_edit, can_delete)
VALUES
  ('super_admin', 'pipeline', true, true, true, true),
  ('admin',       'pipeline', true, true, true, false),
  ('moderator',   'pipeline', true, false, false, false)
ON CONFLICT DO NOTHING;