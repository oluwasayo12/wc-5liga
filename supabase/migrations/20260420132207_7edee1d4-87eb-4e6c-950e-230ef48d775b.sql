-- matches: fixture list synced from API-Football
CREATE TABLE public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text,
  league text NOT NULL,
  season text NOT NULL,
  gameweek int,
  home_team text NOT NULL,
  away_team text NOT NULL,
  kickoff_time timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled',
  home_score int,
  away_score int,
  last_updated timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT matches_status_check CHECK (status IN ('scheduled','live','finished','confirmed'))
);
CREATE UNIQUE INDEX matches_external_id_unique ON public.matches(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX matches_status_kickoff_idx ON public.matches(status, kickoff_time);
CREATE INDEX matches_league_gw_idx ON public.matches(league, season, gameweek);

ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view matches" ON public.matches FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));

-- raw_player_stats: per-source per-player per-match stat lines
CREATE TABLE public.raw_player_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  player_name text,
  club text,
  league text,
  season text,
  gameweek int,
  source text NOT NULL,
  source_priority int NOT NULL,
  mins_played int NOT NULL DEFAULT 0,
  goals int NOT NULL DEFAULT 0,
  assists int NOT NULL DEFAULT 0,
  clean_sheet boolean NOT NULL DEFAULT false,
  saves int NOT NULL DEFAULT 0,
  penalty_saves int NOT NULL DEFAULT 0,
  penalty_misses int NOT NULL DEFAULT 0,
  goals_conceded int NOT NULL DEFAULT 0,
  yellow_cards int NOT NULL DEFAULT 0,
  red_cards int NOT NULL DEFAULT 0,
  own_goals int NOT NULL DEFAULT 0,
  is_final boolean NOT NULL DEFAULT false,
  collected_at timestamptz NOT NULL DEFAULT now(),
  raw_json jsonb,
  CONSTRAINT raw_player_stats_source_check CHECK (source IN ('api_football','fbref','sofascore','whoscored'))
);
CREATE UNIQUE INDEX raw_player_stats_unique
  ON public.raw_player_stats(match_id, COALESCE(player_id::text, player_name), source);
CREATE INDEX raw_player_stats_match_idx ON public.raw_player_stats(match_id);
CREATE INDEX raw_player_stats_gw_idx ON public.raw_player_stats(league, season, gameweek);
CREATE INDEX raw_player_stats_player_idx ON public.raw_player_stats(player_id);

ALTER TABLE public.raw_player_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view raw stats" ON public.raw_player_stats FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));

-- pipeline_runs: per-tick / per-job audit log
CREATE TABLE public.pipeline_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type text NOT NULL,
  league text,
  gameweek int,
  match_id text,
  status text NOT NULL DEFAULT 'running',
  sources_attempted jsonb NOT NULL DEFAULT '[]'::jsonb,
  sources_succeeded jsonb NOT NULL DEFAULT '[]'::jsonb,
  players_updated int NOT NULL DEFAULT 0,
  entries_scored int NOT NULL DEFAULT 0,
  duration_ms int,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT pipeline_runs_run_type_check CHECK (run_type IN ('schedule_sync','pre_match','live_poll','post_match','gameweek_final')),
  CONSTRAINT pipeline_runs_status_check CHECK (status IN ('running','success','failed','partial'))
);
CREATE INDEX pipeline_runs_started_idx ON public.pipeline_runs(started_at DESC);
CREATE INDEX pipeline_runs_type_status_idx ON public.pipeline_runs(run_type, status);

ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view pipeline runs" ON public.pipeline_runs FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'admin'::app_role));