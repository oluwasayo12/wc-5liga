// Mirrors src/lib/scoring-rubric.ts in the main app. Keep the two in sync.
export type Position = "GK" | "DEF" | "MID" | "FWD";

export interface PlayerStats {
  minutes_played: number;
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
}

export const EMPTY_STATS: PlayerStats = {
  minutes_played: 0,
  goals: 0,
  assists: 0,
  clean_sheet: false,
  saves: 0,
  penalty_saves: 0,
  penalty_misses: 0,
  goals_conceded: 0,
  yellow_cards: 0,
  red_cards: 0,
  own_goals: 0,
};

export interface ScoreResult {
  total: number;
  breakdown: Record<string, number>;
}

export function computePlayerPoints(stats: PlayerStats, position: Position): ScoreResult {
  const breakdown: Record<string, number> = {};
  const add = (k: string, pts: number) => {
    if (pts === 0) return;
    breakdown[k] = (breakdown[k] || 0) + pts;
  };

  if (stats.minutes_played > 0) {
    if (stats.minutes_played >= 62) add("playing_62", 2);
    else add("playing_61", 1);
    if (stats.minutes_played >= 90) add("full_90", 1);
  }

  if (stats.goals > 0) {
    const perGoal = position === "GK" || position === "DEF" ? 7 : position === "MID" ? 5 : 4;
    add("goals", stats.goals * perGoal);
    if (stats.goals === 2) add("brace_bonus", 4);
    else if (stats.goals >= 3) add("hattrick_bonus", 7);
  }
  if (stats.assists > 0) add("assists", stats.assists * 3);

  if (stats.clean_sheet && stats.minutes_played >= 60) {
    if (position === "GK" || position === "DEF") add("clean_sheet", 4);
    else if (position === "MID") add("clean_sheet", 1);
  }

  if (position === "GK") {
    add("saves", Math.floor(stats.saves / 3));
    add("penalty_saves", stats.penalty_saves * 5);
  }

  if (stats.penalty_misses > 0) add("penalty_misses", stats.penalty_misses * -2);

  if ((position === "GK" || position === "DEF") && stats.goals_conceded > 0) {
    add("goals_conceded", Math.floor(stats.goals_conceded / 2) * -1);
  }

  if (stats.yellow_cards > 0) add("yellow_card", stats.yellow_cards * -1);
  if (stats.red_cards > 0) add("red_card", stats.red_cards * -3);
  if (stats.own_goals > 0) add("own_goals", stats.own_goals * -2);

  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { total, breakdown };
}
