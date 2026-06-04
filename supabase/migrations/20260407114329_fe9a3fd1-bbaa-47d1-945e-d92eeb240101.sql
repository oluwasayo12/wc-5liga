
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_name text NOT NULL,
  section text NOT NULL,
  can_view boolean NOT NULL DEFAULT false,
  can_create boolean NOT NULL DEFAULT false,
  can_edit boolean NOT NULL DEFAULT false,
  can_delete boolean NOT NULL DEFAULT false,
  UNIQUE(role_name, section)
);

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can manage permissions" ON public.role_permissions
FOR ALL TO authenticated
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Staff can view permissions" ON public.role_permissions
FOR SELECT TO authenticated
USING (true);

INSERT INTO public.role_permissions (role_name, section, can_view, can_create, can_edit, can_delete) VALUES
  ('admin', 'overview', true, true, true, true),
  ('admin', 'gameweeks', true, true, true, true),
  ('admin', 'players', true, true, true, true),
  ('admin', 'scoring', true, true, true, true),
  ('admin', 'entries', true, true, true, true),
  ('admin', 'users', true, true, true, true),
  ('admin', 'prizes', true, true, true, true),
  ('admin', 'notifications', true, true, true, true),
  ('admin', 'roles', false, false, false, false),
  ('moderator', 'overview', true, false, false, false),
  ('moderator', 'gameweeks', true, false, false, false),
  ('moderator', 'players', true, false, false, false),
  ('moderator', 'scoring', true, true, true, false),
  ('moderator', 'entries', true, true, false, false),
  ('moderator', 'users', false, false, false, false),
  ('moderator', 'prizes', false, false, false, false),
  ('moderator', 'notifications', true, true, false, false),
  ('moderator', 'roles', false, false, false, false),
  ('super_admin', 'overview', true, true, true, true),
  ('super_admin', 'gameweeks', true, true, true, true),
  ('super_admin', 'players', true, true, true, true),
  ('super_admin', 'scoring', true, true, true, true),
  ('super_admin', 'entries', true, true, true, true),
  ('super_admin', 'users', true, true, true, true),
  ('super_admin', 'prizes', true, true, true, true),
  ('super_admin', 'notifications', true, true, true, true),
  ('super_admin', 'roles', true, true, true, true);
