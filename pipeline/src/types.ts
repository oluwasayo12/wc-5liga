export type LeagueCode = "EPL" | "LALIGA";
export type SourceName =
  | "api_football"
  | "fbref"
  | "sofascore"
  | "whoscored"
  | "opta_f22";
export type RunType =
  | "schedule_sync"
  | "pre_match"
  | "live_poll"
  | "post_match"
  | "gameweek_final";
export type RunStatus = "running" | "success" | "failed" | "partial";
export type MatchStatus = "scheduled" | "live" | "finished" | "confirmed";

export interface MatchRow {
  id: string;
  external_id: string | null;
  league: string;
  season: string;
  gameweek: number | null;
  home_team: string;
  away_team: string;
  kickoff_time: string;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  last_updated: string;
}

export interface RawPlayerStat {
  match_id: string;
  player_id?: string | null;
  player_name?: string | null;
  club?: string | null;
  league?: string | null;
  season?: string | null;
  gameweek?: number | null;
  source: SourceName;
  source_priority: number;
  mins_played: number;
  goals: number;
  assists: number;
  clean_sheet: boolean;
  saves: number;
  penalty_saves: number;
  penalty_misses: number;
  goals_conceded: number;
  yellow_cards: number;
  red_cards: number;
  own_goals: number;
  is_final: boolean;
  raw_json?: unknown;
}

export interface PipelineRunInput {
  run_type: RunType;
  league?: string | null;
  gameweek?: number | null;
  match_id?: string | null;
}
