import { supabase } from "../db";
import { child } from "../logger";
import type { RawPlayerStat } from "../types";
import { normalisePlayer, type NormalisedStats } from "../normaliser";
import { flagAndPersist } from "../conflictResolver";

const log = child("scoring");

/**
 * For one (league, season, gameweek):
 *  1. Pull all raw_player_stats rows for matches in that GW.
 *  2. Group by (player_id, match_id) and run each group through the
 *     normaliser (priority + conservative-min + strict-max + clean-sheet
 *     "any-true") to produce one canonical NormalisedStats per player+match.
 *  3. In parallel, run the same row-group through flagAndPersist so any
 *     stat disagreements end up in data_conflicts for human review.
 *  4. Aggregate per-player across all their matches in the GW and upsert
 *     into player_match_stats.
 *
 * Returns { playersScored, entriesScored } — entries are scored later by
 * entryScorer.scoreGameweek; this job only produces normalised stats.
 */
export async function scoreGameweek(opts: {
  league: string;
  season: string;
  gameweek: number;
}): Promise<{ playersScored: number; entriesScored: number }> {
  // 1. Find the gameweek in the main app
  const { data: gw, error: gwErr } = await supabase
    .from("gameweeks")
    .select("id, league, season, gw_number")
    .eq("league", opts.league)
    .eq("season", opts.season)
    .eq("gw_number", opts.gameweek)
    .maybeSingle();
  if (gwErr) throw gwErr;
  if (!gw) {
    log.warn("Gameweek row not found", opts);
    return { playersScored: 0, entriesScored: 0 };
  }

  // 2. Pull raw stats for that GW
  const { data: rawRows, error: rawErr } = await supabase
    .from("raw_player_stats")
    .select("*")
    .eq("league", opts.league)
    .eq("season", opts.season)
    .eq("gameweek", opts.gameweek);
  if (rawErr) throw rawErr;

  const rows = (rawRows ?? []) as RawPlayerStat[];
  if (rows.length === 0) {
    log.info("No raw stats to normalise", opts);
    return { playersScored: 0, entriesScored: 0 };
  }

  // 3. Pull match score context for clean-sheet conflict gating
  const matchIds = Array.from(new Set(rows.map((r) => r.match_id)));
  const { data: matchRows } = await supabase
    .from("matches")
    .select("id, home_score, away_score")
    .in("id", matchIds);
  const matchScoreById = new Map<string, boolean>(
    (matchRows ?? []).map((m) => [
      m.id,
      m.home_score !== null && m.away_score !== null,
    ]),
  );

  // 4. Group by (player_id, match_id) — skip rows with no resolved player_id
  const groups = new Map<string, RawPlayerStat[]>();
  for (const r of rows) {
    if (!r.player_id) continue;
    const key = `${r.player_id}::${r.match_id}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }

  // 5. Normalise + flag conflicts per group
  const normalisedByPlayerMatch: NormalisedStats[] = [];
  let conflictsFlagged = 0;
  for (const [key, group] of groups) {
    const [player_id, match_id] = key.split("::");
    const norm = await normalisePlayer(player_id, match_id, group, {
      gameweek_id: gw.id,
    });
    if (norm) normalisedByPlayerMatch.push(norm);

    const flagged = await flagAndPersist(player_id, match_id, group, {
      gameweek_id: gw.id,
      matchScore: { hasScore: matchScoreById.get(match_id) === true },
    });
    conflictsFlagged += flagged;
  }

  // 6. Aggregate per-player across all their matches in the GW
  interface Agg {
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
    is_final: boolean;
  }
  const aggByPlayer = new Map<string, Agg>();
  for (const n of normalisedByPlayerMatch) {
    const cur = aggByPlayer.get(n.player_id);
    if (!cur) {
      aggByPlayer.set(n.player_id, {
        minutes_played: n.mins_played,
        goals: n.goals,
        assists: n.assists,
        clean_sheet: n.clean_sheet,
        saves: n.saves,
        penalty_saves: n.penalty_saves,
        penalty_misses: n.penalty_misses,
        goals_conceded: n.goals_conceded,
        yellow_cards: n.yellow_cards,
        red_cards: n.red_cards,
        own_goals: n.own_goals,
        is_final: n.is_final,
      });
    } else {
      cur.minutes_played += n.mins_played;
      cur.goals += n.goals;
      cur.assists += n.assists;
      cur.clean_sheet = cur.clean_sheet || n.clean_sheet;
      cur.saves += n.saves;
      cur.penalty_saves += n.penalty_saves;
      cur.penalty_misses += n.penalty_misses;
      cur.goals_conceded += n.goals_conceded;
      cur.yellow_cards += n.yellow_cards;
      cur.red_cards += n.red_cards;
      cur.own_goals += n.own_goals;
      cur.is_final = cur.is_final && n.is_final;
    }
  }

  // 7. Upsert into player_match_stats (one row per player per gameweek)
  const pmsRows = Array.from(aggByPlayer.entries()).map(([player_id, a]) => ({
    gameweek_id: gw.id,
    player_id,
    minutes_played: a.minutes_played,
    goals: a.goals,
    assists: a.assists,
    clean_sheet: a.clean_sheet,
    saves: a.saves,
    penalty_saves: a.penalty_saves,
    penalty_misses: a.penalty_misses,
    goals_conceded: a.goals_conceded,
    yellow_cards: a.yellow_cards,
    red_cards: a.red_cards,
    own_goals: a.own_goals,
    updated_at: new Date().toISOString(),
  }));

  if (pmsRows.length) {
    const { error } = await supabase
      .from("player_match_stats")
      .upsert(pmsRows, { onConflict: "gameweek_id,player_id" });
    if (error) log.error("player_match_stats upsert failed", { error: error.message });
  }

  log.info("Normalisation pass complete", {
    league: opts.league,
    gameweek: opts.gameweek,
    rawRows: rows.length,
    groups: groups.size,
    playersAggregated: pmsRows.length,
    conflictsFlagged,
  });

  // Entries are scored downstream by entryScorer.scoreGameweek.
  return { playersScored: pmsRows.length, entriesScored: 0 };
}
