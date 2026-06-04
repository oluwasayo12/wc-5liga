CREATE EXTENSION IF NOT EXISTS fuzzystrmatch WITH SCHEMA extensions;

CREATE TABLE public.unmatched_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  external_player_id text,
  raw_name text NOT NULL,
  raw_club text,
  league text,
  season text,
  match_id text,
  closest_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  closest_player_name text,
  closest_distance int,
  occurrences int NOT NULL DEFAULT 1,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  resolved boolean NOT NULL DEFAULT false,
  resolved_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolved_by uuid,
  CONSTRAINT unmatched_players_source_check CHECK (source IN ('api_football','fbref','sofascore','whoscored'))
);
CREATE UNIQUE INDEX unmatched_players_unique
  ON public.unmatched_players(source, raw_name, COALESCE(raw_club,''));
CREATE INDEX unmatched_players_resolved_idx ON public.unmatched_players(resolved, last_seen_at DESC);

ALTER TABLE public.unmatched_players ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view unmatched players" ON public.unmatched_players FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Staff update unmatched players" ON public.unmatched_players FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));

-- Daily API-Football usage counter (for rate-limit tracking)
CREATE TABLE public.api_usage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  request_count int NOT NULL DEFAULT 0,
  rate_limited_count int NOT NULL DEFAULT 0,
  last_request_at timestamptz,
  CONSTRAINT api_usage_daily_source_check CHECK (source IN ('api_football','fbref','sofascore','whoscored'))
);
CREATE UNIQUE INDEX api_usage_daily_unique ON public.api_usage_daily(source, usage_date);

ALTER TABLE public.api_usage_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view api usage" ON public.api_usage_daily FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));