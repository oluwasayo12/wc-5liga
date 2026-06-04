
-- =========================================
-- ALTER existing tables (additive only)
-- =========================================
ALTER TABLE public.gameweeks
  ADD COLUMN IF NOT EXISTS round_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS match_day_date date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS is_wc boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS nation_limit int DEFAULT 1;

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS nationality text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS is_eliminated boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS eliminated_at_round text DEFAULT NULL;

ALTER TABLE public.entries
  ADD COLUMN IF NOT EXISTS round_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS match_day_date date DEFAULT NULL;

ALTER TABLE public.raw_player_stats
  ADD COLUMN IF NOT EXISTS man_of_match boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS advancement_bonus boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS wc_bonus_points int DEFAULT 0;

ALTER TABLE public.scores
  ADD COLUMN IF NOT EXISTS wc_bonus_points int DEFAULT 0;

-- =========================================
-- nations
-- =========================================
CREATE TABLE public.nations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  fifa_code text NOT NULL UNIQUE,
  group_name text,
  is_eliminated boolean DEFAULT false,
  eliminated_at_round text DEFAULT NULL,
  eliminated_at timestamptz DEFAULT NULL,
  flag_emoji text
);

GRANT SELECT ON public.nations TO authenticated;
GRANT ALL ON public.nations TO service_role;

ALTER TABLE public.nations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view nations"
  ON public.nations FOR SELECT TO authenticated USING (true);

CREATE POLICY "Staff manage nations"
  ON public.nations FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- =========================================
-- wc_tournament_standings
-- =========================================
CREATE TABLE public.wc_tournament_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  total_points int DEFAULT 0,
  match_days_played int DEFAULT 0,
  best_match_day_score int DEFAULT 0,
  best_match_day_id uuid REFERENCES public.gameweeks(id),
  knockout_points int DEFAULT 0,
  last_updated_at timestamptz DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.wc_tournament_standings TO authenticated;
GRANT ALL ON public.wc_tournament_standings TO service_role;

ALTER TABLE public.wc_tournament_standings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated view standings"
  ON public.wc_tournament_standings FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users insert own standings"
  ON public.wc_tournament_standings FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own standings"
  ON public.wc_tournament_standings FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- =========================================
-- wc_match_day_config
-- =========================================
CREATE TABLE public.wc_match_day_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gameweek_id uuid REFERENCES public.gameweeks(id) ON DELETE CASCADE UNIQUE,
  match_day_number int NOT NULL,
  match_day_label text,
  nation_limit int NOT NULL DEFAULT 2,
  active_nations jsonb,
  fixture_summary text,
  prize_pool numeric DEFAULT 500000
);

GRANT SELECT ON public.wc_match_day_config TO authenticated;
GRANT ALL ON public.wc_match_day_config TO service_role;

ALTER TABLE public.wc_match_day_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated view match day config"
  ON public.wc_match_day_config FOR SELECT TO authenticated USING (true);

CREATE POLICY "Staff manage match day config"
  ON public.wc_match_day_config FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- =========================================
-- Seed nations (48 WC 2026 qualified/projected nations)
-- Group assignments are representative pending the official draw.
-- =========================================
INSERT INTO public.nations (name, fifa_code, group_name, flag_emoji) VALUES
  ('Canada',         'CAN', 'Group A', '🇨🇦'),
  ('Mexico',         'MEX', 'Group B', '🇲🇽'),
  ('United States',  'USA', 'Group C', '🇺🇸'),
  ('Argentina',      'ARG', 'Group D', '🇦🇷'),
  ('Brazil',         'BRA', 'Group E', '🇧🇷'),
  ('France',         'FRA', 'Group F', '🇫🇷'),
  ('England',        'ENG', 'Group G', '🏴󠁧󠁢󠁥󠁮󠁧󠁿'),
  ('Spain',          'ESP', 'Group H', '🇪🇸'),
  ('Germany',        'GER', 'Group I', '🇩🇪'),
  ('Portugal',       'POR', 'Group J', '🇵🇹'),
  ('Netherlands',    'NED', 'Group K', '🇳🇱'),
  ('Belgium',        'BEL', 'Group L', '🇧🇪'),
  ('Italy',          'ITA', 'Group A', '🇮🇹'),
  ('Croatia',        'CRO', 'Group B', '🇭🇷'),
  ('Uruguay',        'URU', 'Group C', '🇺🇾'),
  ('Colombia',       'COL', 'Group D', '🇨🇴'),
  ('Ecuador',        'ECU', 'Group E', '🇪🇨'),
  ('Switzerland',    'SUI', 'Group F', '🇨🇭'),
  ('Denmark',        'DEN', 'Group G', '🇩🇰'),
  ('Austria',        'AUT', 'Group H', '🇦🇹'),
  ('Poland',         'POL', 'Group I', '🇵🇱'),
  ('Turkey',         'TUR', 'Group J', '🇹🇷'),
  ('Norway',         'NOR', 'Group K', '🇳🇴'),
  ('Scotland',       'SCO', 'Group L', '🏴󠁧󠁢󠁳󠁣󠁴󠁿'),
  ('Japan',          'JPN', 'Group A', '🇯🇵'),
  ('South Korea',    'KOR', 'Group B', '🇰🇷'),
  ('Iran',           'IRN', 'Group C', '🇮🇷'),
  ('Australia',      'AUS', 'Group D', '🇦🇺'),
  ('Saudi Arabia',   'KSA', 'Group E', '🇸🇦'),
  ('Qatar',          'QAT', 'Group F', '🇶🇦'),
  ('Uzbekistan',     'UZB', 'Group G', '🇺🇿'),
  ('Jordan',         'JOR', 'Group H', '🇯🇴'),
  ('Morocco',        'MAR', 'Group I', '🇲🇦'),
  ('Senegal',        'SEN', 'Group J', '🇸🇳'),
  ('Tunisia',        'TUN', 'Group K', '🇹🇳'),
  ('Algeria',        'ALG', 'Group L', '🇩🇿'),
  ('Egypt',          'EGY', 'Group A', '🇪🇬'),
  ('Nigeria',        'NGA', 'Group B', '🇳🇬'),
  ('Ivory Coast',    'CIV', 'Group C', '🇨🇮'),
  ('Ghana',          'GHA', 'Group D', '🇬🇭'),
  ('Cameroon',       'CMR', 'Group E', '🇨🇲'),
  ('South Africa',   'RSA', 'Group F', '🇿🇦'),
  ('New Zealand',    'NZL', 'Group G', '🇳🇿'),
  ('Costa Rica',     'CRC', 'Group H', '🇨🇷'),
  ('Panama',         'PAN', 'Group I', '🇵🇦'),
  ('Jamaica',        'JAM', 'Group J', '🇯🇲'),
  ('Paraguay',       'PAR', 'Group K', '🇵🇾'),
  ('Peru',           'PER', 'Group L', '🇵🇪');
