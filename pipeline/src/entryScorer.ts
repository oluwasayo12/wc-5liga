/**
 * Entry scorer — runs once a gameweek's matches are all final.
 *
 * Flow:
 *   1. Verify every match in (league, gameweek) has status in ('finished','confirmed').
 *   2. Pull all entries for that gameweek.
 *   3. For each entry's 5 stored players:
 *        - look up their normalised player_match_stats row
 *        - calculate points via scoringEngine.calculatePoints
 *        - upsert into the `scores` table
 *   4. Sum the 5 player totals → entry.total_points.
 *   5. Rank entries DESC by total_points, ASC by created_at for ties.
 *   6. Update `entries` (total_points, rank).
 *   7. Mark gameweek status='scored'.
 *   8. Log summary to pipeline_runs (entries_scored, players_updated, duration).
 */
import { supabase } from "./db";
import { logger } from "./logger";
import { startRun, finishRun } from "./runs";
import { calculatePoints, type Position } from "./scoringEngine";

interface StoredPlayer {
  id: string;
  name?: string;
  club?: string;
  position?: string;
}

interface EntryRow {
  id: string;
  user_id: string;
  gameweek_id: string;
  players: StoredPlayer[] | unknown;
  created_at: string;
}

interface PlayerLookup {
  id: string;
  position: string;
}

interface MatchStatsLookup {
  player_id: string;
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

export interface EntryScoringResult {
  league: string;
  gameweek: number;
  entriesScored: number;
  playersUpdated: number;
  ranked: boolean;
}

function asPlayers(raw: unknown): StoredPlayer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => (typeof p === "object" && p !== null ? (p as StoredPlayer) : null))
    .filter((p): p is StoredPlayer => !!p && typeof p.id === "string");
}

/** Verify every match in (league, gameweek) is in a terminal state. */
async function gameweekMatchesAllFinal(
  league: string,
  gameweek: number,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("matches")
    .select("id, status")
    .eq("league", league)
    .eq("gameweek", gameweek);
  if (error) throw new Error(`matches lookup failed: ${error.message}`);
  if (!data || data.length === 0) return false;
  return data.every((m) => m.status === "finished" || m.status === "confirmed");
}

export async function scoreGameweek(
  gameweek_id: string,
  opts?: { force?: boolean },
): Promise<EntryScoringResult> {
  const { data: gw, error: gwErr } = await supabase
    .from("gameweeks")
    .select("id, league, gw_number, status")
    .eq("id", gameweek_id)
    .single();
  if (gwErr || !gw) throw new Error(`gameweek ${gameweek_id} not found`);

  const run = await startRun({
    run_type: "gameweek_final",
    league: gw.league,
    gameweek: gw.gw_number,
  });

  try {
    if (!opts?.force) {
      const ready = await gameweekMatchesAllFinal(gw.league, gw.gw_number);
      if (!ready) {
        await finishRun(run, "failed", "not all matches final yet");
        return {
          league: gw.league,
          gameweek: gw.gw_number,
          entriesScored: 0,
          playersUpdated: 0,
          ranked: false,
        };
      }
    }

    // Fetch entries
    const { data: entriesRaw, error: entriesErr } = await supabase
      .from("entries")
      .select("id, user_id, gameweek_id, players, created_at")
      .eq("gameweek_id", gameweek_id);
    if (entriesErr) throw new Error(`entries fetch: ${entriesErr.message}`);
    const entries: EntryRow[] = (entriesRaw ?? []) as EntryRow[];

    if (entries.length === 0) {
      await supabase.from("gameweeks").update({ status: "scored" }).eq("id", gameweek_id);
      await finishRun(run, "success");
      return {
        league: gw.league,
        gameweek: gw.gw_number,
        entriesScored: 0,
        playersUpdated: 0,
        ranked: true,
      };
    }

    // Collect every player_id referenced
    const playerIds = new Set<string>();
    for (const e of entries) {
      for (const p of asPlayers(e.players)) playerIds.add(p.id);
    }
    const playerIdList = [...playerIds];

    // Pull positions from players table
    const { data: playerRows, error: playersErr } = await supabase
      .from("players")
      .select("id, position")
      .in("id", playerIdList);
    if (playersErr) throw new Error(`players fetch: ${playersErr.message}`);
    const positionByPlayer = new Map<string, Position>();
    for (const p of (playerRows ?? []) as PlayerLookup[]) {
      positionByPlayer.set(p.id, p.position as Position);
    }

    // Pull this gameweek's normalised stats
    const { data: statsRows, error: statsErr } = await supabase
      .from("player_match_stats")
      .select(
        "player_id, minutes_played, goals, assists, clean_sheet, saves, penalty_saves, penalty_misses, goals_conceded, yellow_cards, red_cards, own_goals",
      )
      .eq("gameweek_id", gameweek_id)
      .in("player_id", playerIdList);
    if (statsErr) throw new Error(`stats fetch: ${statsErr.message}`);
    const statsByPlayer = new Map<string, MatchStatsLookup>();
    for (const s of (statsRows ?? []) as MatchStatsLookup[]) {
      statsByPlayer.set(s.player_id, s);
    }

    // Score each entry
    const scoreRows: Array<{
      entry_id: string;
      gameweek_id: string;
      player_id: string;
      total_points: number;
      points_breakdown: Record<string, number>;
    }> = [];

    const entryTotals = new Map<string, number>();
    let playersUpdated = 0;

    for (const entry of entries) {
      let entryTotal = 0;
      for (const p of asPlayers(entry.players)) {
        const pos = positionByPlayer.get(p.id) ?? (p.position as Position) ?? "MID";
        const stat = statsByPlayer.get(p.id);
        const result = calculatePoints(
          {
            mins_played: stat?.minutes_played ?? 0,
            goals: stat?.goals ?? 0,
            assists: stat?.assists ?? 0,
            clean_sheet: stat?.clean_sheet ?? false,
            saves: stat?.saves ?? 0,
            penalty_saves: stat?.penalty_saves ?? 0,
            penalty_misses: stat?.penalty_misses ?? 0,
            goals_conceded: stat?.goals_conceded ?? 0,
            yellow_cards: stat?.yellow_cards ?? 0,
            red_cards: stat?.red_cards ?? 0,
            own_goals: stat?.own_goals ?? 0,
          },
          pos,
        );
        scoreRows.push({
          entry_id: entry.id,
          gameweek_id: entry.gameweek_id,
          player_id: p.id,
          total_points: result.total,
          points_breakdown: result.breakdown,
        });
        entryTotal += result.total;
        playersUpdated++;
      }
      entryTotals.set(entry.id, entryTotal);
    }

    // Replace previous scores for this gameweek (idempotent re-scoring)
    const entryIds = entries.map((e) => e.id);
    if (entryIds.length > 0) {
      const { error: delErr } = await supabase
        .from("scores")
        .delete()
        .eq("gameweek_id", gameweek_id)
        .in("entry_id", entryIds);
      if (delErr) logger.warn("scores delete failed", { error: delErr.message });
    }
    if (scoreRows.length > 0) {
      // Insert in chunks to stay under request size
      const CHUNK = 500;
      for (let i = 0; i < scoreRows.length; i += CHUNK) {
        const slice = scoreRows.slice(i, i + CHUNK);
        const { error: insErr } = await supabase.from("scores").insert(slice);
        if (insErr) throw new Error(`scores insert: ${insErr.message}`);
      }
    }

    // Rank: DESC by total_points, ASC by created_at for ties
    const ranking = entries
      .map((e) => ({ id: e.id, total: entryTotals.get(e.id) ?? 0, created_at: e.created_at }))
      .sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        return a.created_at.localeCompare(b.created_at);
      });

    for (let i = 0; i < ranking.length; i++) {
      const r = ranking[i];
      const { error: upErr } = await supabase
        .from("entries")
        .update({ total_points: r.total, rank: i + 1 })
        .eq("id", r.id);
      if (upErr)
        logger.warn("entry rank update failed", { entry: r.id, error: upErr.message });
    }

    await supabase.from("gameweeks").update({ status: "scored" }).eq("id", gameweek_id);

    run.entriesScored = entries.length;
    run.playersUpdated = playersUpdated;
    await finishRun(run, "success");

    return {
      league: gw.league,
      gameweek: gw.gw_number,
      entriesScored: entries.length,
      playersUpdated,
      ranked: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await finishRun(run, "failed", msg);
    throw err;
  }
}
