-- WC scoring fields on player_match_stats
ALTER TABLE public.player_match_stats
  ADD COLUMN IF NOT EXISTS man_of_match boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS advancement_bonus boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shootout_saves integer NOT NULL DEFAULT 0;

-- Golden boot bonus tracking on scores breakdown is handled in points_breakdown JSON; no new columns needed.
-- wc_bonus_points already exists on scores and raw_player_stats.
