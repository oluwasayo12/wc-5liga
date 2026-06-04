import { supabase } from "../db";
import { child } from "../logger";
import { startRun, finishRun } from "../runs";
import { scoreGameweek as normaliseGameweekStats } from "./scoring";
import { scoreGameweek as scoreEntries } from "../entryScorer";

const log = child("gw-final");

/**
 * Find any (league, season, gameweek) where every match is finished.
 * For each such gameweek:
 *   1. Mark raw_player_stats rows as is_final=true and matches as confirmed.
 *   2. Run the normaliser + conflict detector to refresh player_match_stats.
 *   3. Hand off to entryScorer.scoreGameweek to score every entry, rank
 *      them, and flip the gameweek to status='scored'.
 */
export async function runGameweekFinaliser(): Promise<void> {
  const handle = await startRun({ run_type: "gameweek_final" });
  try {
    const { data: matches, error } = await supabase
      .from("matches")
      .select("league, season, gameweek, status")
      .not("gameweek", "is", null);
    if (error) throw error;

    // Group by (league, season, gameweek)
    const byKey = new Map<
      string,
      { league: string; season: string; gameweek: number; total: number; finished: number }
    >();
    for (const m of matches ?? []) {
      if (m.gameweek == null) continue;
      const key = `${m.league}|${m.season}|${m.gameweek}`;
      const cur = byKey.get(key) ?? {
        league: m.league,
        season: String(m.season),
        gameweek: m.gameweek,
        total: 0,
        finished: 0,
      };
      cur.total += 1;
      if (m.status === "finished" || m.status === "confirmed") cur.finished += 1;
      byKey.set(key, cur);
    }

    let entriesScored = 0;
    let playersScored = 0;
    for (const v of byKey.values()) {
      if (v.total === 0 || v.finished < v.total) continue;
      log.info("Finalising gameweek", v);

      // Mark stats final
      const { error: updErr } = await supabase
        .from("raw_player_stats")
        .update({ is_final: true })
        .eq("league", v.league)
        .eq("season", v.season)
        .eq("gameweek", v.gameweek);
      if (updErr) log.warn("Failed to mark raw stats final", { error: updErr.message });

      // Mark matches confirmed
      await supabase
        .from("matches")
        .update({ status: "confirmed", last_updated: new Date().toISOString() })
        .eq("league", v.league)
        .eq("season", v.season)
        .eq("gameweek", v.gameweek)
        .eq("status", "finished");

      // Normalise raw → player_match_stats (+ flag conflicts)
      const normResult = await normaliseGameweekStats({
        league: v.league,
        season: v.season,
        gameweek: v.gameweek,
      });
      playersScored += normResult.playersScored;

      // Look up the gameweek_id and score entries
      const { data: gw, error: gwErr } = await supabase
        .from("gameweeks")
        .select("id")
        .eq("league", v.league)
        .eq("season", v.season)
        .eq("gw_number", v.gameweek)
        .maybeSingle();
      if (gwErr || !gw) {
        log.warn("Gameweek row missing — cannot score entries", v);
        continue;
      }

      try {
        const entryResult = await scoreEntries(gw.id);
        entriesScored += entryResult.entriesScored;
      } catch (e) {
        log.error("Entry scoring failed", {
          gw: v.gameweek,
          err: (e as Error).message,
        });
      }
    }

    handle.playersUpdated = playersScored;
    handle.entriesScored = entriesScored;
    log.info("Gameweek finaliser done", { playersScored, entriesScored });
    await finishRun(handle, "success");
  } catch (err) {
    log.error("Gameweek finaliser failed", { err: (err as Error).message });
    await finishRun(handle, "failed", (err as Error).message);
  }
}
