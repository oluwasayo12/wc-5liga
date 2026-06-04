import { supabase } from "../db";
import { child } from "../logger";
import { startRun, finishRun } from "../runs";
import { collectLiveStats } from "../collectors/apiFootball";
import type { MatchRow } from "../types";

const log = child("live-poll");

/** During matches: fast, single-source (api_football) refresh via the collector module. */
export async function runLivePoll(): Promise<void> {
  const handle = await startRun({ run_type: "live_poll" });
  try {
    const { data: live, error } = await supabase
      .from("matches")
      .select("*")
      .eq("status", "live");
    if (error) throw error;

    let updated = 0;
    let succeededAny = false;

    for (const m of (live as MatchRow[]) ?? []) {
      if (!m.external_id) continue;
      try {
        const result = await collectLiveStats(
          m.external_id,
          { league: m.league, season: m.season, gameweek: m.gameweek },
          handle,
        );
        updated += result.playersUpserted;
        if (result.playersUpserted > 0) succeededAny = true;
      } catch (err) {
        log.error("Live poll failed for match — continuing", {
          matchId: m.external_id,
          err: (err as Error).message,
        });
      }
    }

    handle.playersUpdated = updated;
    log.info("Live poll done", { updated, matches: live?.length ?? 0 });
    await finishRun(handle, succeededAny || (live?.length ?? 0) === 0 ? "success" : "partial");
  } catch (err) {
    log.error("Live poll failed", { err: (err as Error).message });
    await finishRun(handle, "failed", (err as Error).message);
  }
}
