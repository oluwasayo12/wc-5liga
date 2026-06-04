// 5Liga official scoring rubric (per-player, per-gameweek).
// Based on the published scoring template. Used by both the admin UI
// (live preview while entering stats) and the scoring edge function.

export type Position = "GK" | "DEF" | "MID" | "FWD";

export interface PlayerStats {
  minutes_played: number;
  goals: number;
  assists: number;
  clean_sheet: boolean;
  saves: number;          // GK only
  penalty_saves: number;
  penalty_misses: number;
  goals_conceded: number; // counts for GK/DEF
  yellow_cards: number;
  red_cards: number;
  own_goals: number;
  // World Cup bonus fields (optional, used when the gameweek is a WC match day)
  man_of_match?: boolean;
  advancement_bonus?: boolean;
  shootout_saves?: number;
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
  man_of_match: false,
  advancement_bonus: false,
  shootout_saves: 0,
};


export interface ScoreLine {
  label: string;
  points: number;
}

export interface ScoreResult {
  total: number;
  breakdown: Record<string, number>; // machine-readable
  lines: ScoreLine[];                // human-readable
}

/**
 * Compute fantasy points for one player given their match stats and position.
 *
 * Rules (from 5Liga scoring template):
 * - 1 pt for playing up to 61 minutes
 * - 2 pts for playing 62 minutes or more
 * - 1 extra pt for playing the full 90 minutes
 * - Goal: 7 (GK/DEF), 5 (MID), 4 (FWD)
 * - Assist: 3
 * - Clean sheet: 4 (GK/DEF), 1 (MID)
 * - Every 3 saves (GK): 1
 * - Penalty save: 5
 * - Penalty miss: -2
 * - Every 2 goals conceded (GK/DEF): -1
 * - Yellow card: -1
 * - Red card: -3
 * - Own goal: -2
 * - Bonus: scoring 2 goals: +4; scoring 3+ goals: +7
 */
export function computePlayerPoints(stats: PlayerStats, position: Position): ScoreResult {
  const lines: ScoreLine[] = [];
  const breakdown: Record<string, number> = {};

  const add = (key: string, label: string, points: number) => {
    if (points === 0) return;
    breakdown[key] = (breakdown[key] || 0) + points;
    lines.push({ label, points });
  };

  // Appearance
  if (stats.minutes_played > 0) {
    if (stats.minutes_played >= 62) add("playing_62", "Played 62+ minutes", 2);
    else add("playing_61", "Played up to 61 minutes", 1);
    if (stats.minutes_played >= 90) add("full_90", "Played the full 90 minutes", 1);
  }

  // Goals
  if (stats.goals > 0) {
    const perGoal = position === "GK" || position === "DEF" ? 7 : position === "MID" ? 5 : 4;
    add("goals", `${stats.goals} goal${stats.goals > 1 ? "s" : ""} (×${perGoal})`, stats.goals * perGoal);
    // Bonus brace / hat-trick
    if (stats.goals === 2) add("brace_bonus", "Bonus: scored 2 goals", 4);
    else if (stats.goals >= 3) add("hattrick_bonus", "Bonus: scored 3+ goals", 7);
  }

  // Assists
  if (stats.assists > 0) {
    add("assists", `${stats.assists} assist${stats.assists > 1 ? "s" : ""} (×3)`, stats.assists * 3);
  }

  // Clean sheet (only credits players who actually played)
  if (stats.clean_sheet && stats.minutes_played >= 60) {
    if (position === "GK" || position === "DEF") add("clean_sheet", "Clean sheet", 4);
    else if (position === "MID") add("clean_sheet", "Clean sheet", 1);
  }

  // GK only
  if (position === "GK") {
    const saveBlocks = Math.floor(stats.saves / 3);
    if (saveBlocks > 0) add("saves", `${saveBlocks} × (3 saves)`, saveBlocks);
    if (stats.penalty_saves > 0) add("penalty_saves", `${stats.penalty_saves} penalty save${stats.penalty_saves > 1 ? "s" : ""} (×5)`, stats.penalty_saves * 5);
  }

  // Penalty misses (any position)
  if (stats.penalty_misses > 0) {
    add("penalty_misses", `${stats.penalty_misses} penalty miss${stats.penalty_misses > 1 ? "es" : ""} (×-2)`, stats.penalty_misses * -2);
  }

  // Goals conceded (GK/DEF, every 2 = -1)
  if ((position === "GK" || position === "DEF") && stats.goals_conceded > 0) {
    const concedeBlocks = Math.floor(stats.goals_conceded / 2);
    if (concedeBlocks > 0) add("goals_conceded", `${concedeBlocks} × (2 conceded)`, concedeBlocks * -1);
  }

  // Cards
  if (stats.yellow_cards > 0) add("yellow_card", `${stats.yellow_cards} yellow card${stats.yellow_cards > 1 ? "s" : ""}`, stats.yellow_cards * -1);
  if (stats.red_cards > 0) add("red_card", `${stats.red_cards} red card${stats.red_cards > 1 ? "s" : ""}`, stats.red_cards * -3);
  if (stats.own_goals > 0) add("own_goals", `${stats.own_goals} own goal${stats.own_goals > 1 ? "s" : ""} (×-2)`, stats.own_goals * -2);

  const total = lines.reduce((sum, l) => sum + l.points, 0);
  return { total, breakdown, lines };
}

export const RUBRIC_REFERENCE: { action: string; points: string }[] = [
  { action: "For playing up to 61 minutes", points: "1" },
  { action: "For playing 62 minutes or more", points: "2" },
  { action: "For playing the full 90 minutes", points: "+1" },
  { action: "Goal scored by goalkeeper or defender", points: "7" },
  { action: "Goal scored by a midfielder", points: "5" },
  { action: "Goal scored by a forward", points: "4" },
  { action: "Goal assist", points: "3" },
  { action: "Clean sheet (GK / defender)", points: "4" },
  { action: "Clean sheet (midfielder)", points: "1" },
  { action: "Every 3 shot saves by a goalkeeper", points: "1" },
  { action: "Each penalty save", points: "5" },
  { action: "Each penalty miss", points: "-2" },
  { action: "Every 2 goals conceded (GK / defender)", points: "-1" },
  { action: "Each yellow card", points: "-1" },
  { action: "Each red card", points: "-3" },
  { action: "Each own goal", points: "-2" },
  { action: "Bonus: scoring 2 goals", points: "+4" },
  { action: "Bonus: scoring 3 goals or more", points: "+7" },
];
