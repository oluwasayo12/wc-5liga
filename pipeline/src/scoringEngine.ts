/**
 * Scoring engine — turns NormalisedStats + position into a 5Liga points
 * breakdown. Mirrors the rubric used in the main app's
 * src/lib/scoring-rubric.ts so the website and the pipeline produce
 * identical totals.
 *
 * Rubric summary:
 *   appearance     1pt for any minutes
 *   appearance_60  +1pt (so 60+ mins = 2)
 *   full_90        +1pt
 *   goals          GK/DEF=7 · MID=5 · FWD=4 per goal
 *   brace_bonus    +4pt (exactly 2)
 *   hattrick_bonus +7pt (3+, replaces brace)
 *   assists        3pt each
 *   clean_sheet    GK/DEF 4pt · MID 1pt · FWD 0pt
 *   saves_bonus    GK only: floor(saves / 3)
 *   penalty_saves  GK only: 5pt each
 *   penalty_miss   −2pt each
 *   gc_deduction   GK/DEF: −floor(goals_conceded / 2)
 *   yellow_card    −1pt each
 *   red_card       −3pt
 *   own_goal       −2pt each
 *   total clamped at 0 minimum
 */

export type Position = "GK" | "DEF" | "MID" | "FWD";

export interface NormalisedScoringStats {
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
}

export interface PointsBreakdown {
  total: number;
  breakdown: Record<string, number>;
}

export function calculatePoints(
  stats: NormalisedScoringStats,
  position: Position,
): PointsBreakdown {
  let pts = 0;
  const breakdown: Record<string, number> = {};

  // Appearance points
  if (stats.mins_played >= 60) { pts += 2; breakdown.appearance_60 = 2; }
  else if (stats.mins_played > 0) { pts += 1; breakdown.appearance = 1; }
  if (stats.mins_played >= 90) { pts += 1; breakdown.full_90 = 1; }

  // Goal points
  const goalPts = position === 'GK' || position === 'DEF' ? 7
                : position === 'MID' ? 5 : 4;
  if (stats.goals > 0) {
    pts += stats.goals * goalPts;
    breakdown.goals = stats.goals * goalPts;
  }

  // Brace / hat-trick bonus
  if (stats.goals >= 3) { pts += 7; breakdown.hattrick_bonus = 7; }
  else if (stats.goals === 2) { pts += 4; breakdown.brace_bonus = 4; }

  // Assists
  if (stats.assists > 0) { pts += stats.assists * 3; breakdown.assists = stats.assists * 3; }

  // Clean sheet
  if (stats.clean_sheet) {
    if (position === 'GK' || position === 'DEF') { pts += 4; breakdown.clean_sheet = 4; }
    else if (position === 'MID') { pts += 1; breakdown.clean_sheet = 1; }
  }

  // Goalkeeper saves
  if (position === 'GK' && stats.saves >= 3) {
    const saveBonus = Math.floor(stats.saves / 3);
    pts += saveBonus; breakdown.saves_bonus = saveBonus;
  }

  // Penalty saves
  if (stats.penalty_saves > 0) { pts += stats.penalty_saves * 5; breakdown.penalty_saves = stats.penalty_saves * 5; }

  // Deductions
  if (stats.penalty_misses > 0) { pts -= stats.penalty_misses * 2; breakdown.penalty_miss = -(stats.penalty_misses * 2); }
  if (stats.goals_conceded >= 2 && (position === 'GK' || position === 'DEF')) {
    const deduct = -Math.floor(stats.goals_conceded / 2);
    pts += deduct; breakdown.goals_conceded = deduct;
  }
  if (stats.yellow_cards > 0) { pts -= stats.yellow_cards; breakdown.yellow_card = -(stats.yellow_cards); }
  if (stats.red_cards > 0) { pts -= 3; breakdown.red_card = -3; }
  if (stats.own_goals > 0) { pts -= stats.own_goals * 2; breakdown.own_goals = -(stats.own_goals * 2); }

  return { total: Math.max(pts, 0), breakdown };
}
