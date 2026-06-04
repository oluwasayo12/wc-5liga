import { supabase } from "../db";
import { child } from "../logger";
import { startRun, finishRun, attemptSource, succeedSource } from "../runs";
import { collectPostMatchStats } from "../collectors/apiFootball";
import { FBrefScraper } from "../sources/fbref";
import { SofascoreClient } from "../sources/sofascore";
import { WhoScoredScraper } from "../sources/whoscored";
import { upsertRawStats } from "../storage/rawStats";
import type { MatchRow } from "../types";

const log = child("post-match");

/**
 * After full-time, scrape every source we have. Each source's rows go into
 * raw_player_stats independently — merging happens later in the scoring step.
 *
 * NOTE: source-specific match URL/IDs (FBref URL, Sofascore event ID, WhoScored
 * URL) need to be resolvable from your matches table. If you don't store them
 * yet, add columns or a side table; for now this job will skip non-API sources
 * if a URL/ID isn't supplied via env (AUX_<SOURCE>_<EXTERNAL_ID>=...).
 */
export async function runPostMatchCollection(): Promise<void> {
  const handle = await startRun({ run_type: "post_match" });
  try {
    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const { data: matches, error } = await supabase
      .from("matches")
      .select("*")
      .eq("status", "finished")
      .gte("last_updated", fourHoursAgo);
    if (error) throw error;

    const fbref = new FBrefScraper();
    const sofa = new SofascoreClient();
    const whoscored = new WhoScoredScraper();

    let updated = 0;
    for (const m of (matches as MatchRow[]) ?? []) {
      if (!m.external_id) continue;
      const meta = {
        league: m.league,
        season: m.season,
        gameweek: m.gameweek,
        isFinal: true,
      };

      // 1. API-Football (priority 1) — uses the new collector module which
      // handles rate limits, player matching, own-goal events, and clean sheets.
      try {
        const r = await collectPostMatchStats(
          {
            external_id: m.external_id,
            league: m.league,
            season: m.season,
            gameweek: m.gameweek,
            home_team: m.home_team,
            away_team: m.away_team,
            home_score: m.home_score,
            away_score: m.away_score,
          },
          handle,
        );
        updated += r.playersUpserted;
      } catch (err) {
        log.error("API-Football post-match failed for fixture — continuing", {
          matchId: m.external_id,
          err: (err as Error).message,
        });
      }

      const fbrefUrl = process.env[`AUX_FBREF_${m.external_id}`];
      if (fbrefUrl && fbref.enabled) {
        attemptSource(handle, "fbref");
        const rows = await fbref.fetch(m.external_id, fbrefUrl, meta);
        const n = await upsertRawStats(rows);
        if (n) succeedSource(handle, "fbref");
        updated += n;
      }

      const sofaId = process.env[`AUX_SOFASCORE_${m.external_id}`];
      if (sofaId && sofa.enabled) {
        attemptSource(handle, "sofascore");
        const rows = await sofa.fetch(m.external_id, sofaId, meta);
        const n = await upsertRawStats(rows);
        if (n) succeedSource(handle, "sofascore");
        updated += n;
      }

      const wsUrl = process.env[`AUX_WHOSCORED_${m.external_id}`];
      if (wsUrl && whoscored.enabled) {
        attemptSource(handle, "whoscored");
        const rows = await whoscored.fetch(m.external_id, wsUrl, meta);
        const n = await upsertRawStats(rows);
        if (n) succeedSource(handle, "whoscored");
        updated += n;
      }
    }

    handle.playersUpdated = updated;
    const status =
      handle.attempted.length === 0
        ? "success"
        : handle.succeeded.length === handle.attempted.length
          ? "success"
          : handle.succeeded.length > 0
            ? "partial"
            : "failed";
    log.info("Post-match collection done", {
      updated,
      attempted: handle.attempted,
      succeeded: handle.succeeded,
    });
    await finishRun(handle, status);
  } catch (err) {
    log.error("Post-match collection failed", { err: (err as Error).message });
    await finishRun(handle, "failed", (err as Error).message);
  }
}
