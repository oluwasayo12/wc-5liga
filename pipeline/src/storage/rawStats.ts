import { supabase } from "../db";
import { child } from "../logger";
import type { RawPlayerStat } from "../types";

const log = child("persist-stats");

/**
 * Upsert raw rows from a single source into raw_player_stats.
 * The unique index (match_id, COALESCE(player_id, player_name), source)
 * ensures we keep one row per source per player per match.
 */
export async function upsertRawStats(rows: RawPlayerStat[]): Promise<number> {
  if (!rows.length) return 0;
  // Try to resolve player_id by exact name match if not already set.
  const namesNeedingLookup = Array.from(
    new Set(rows.filter((r) => !r.player_id && r.player_name).map((r) => r.player_name!)),
  );
  if (namesNeedingLookup.length) {
    const { data } = await supabase
      .from("players")
      .select("id, name")
      .in("name", namesNeedingLookup);
    const byName = new Map((data ?? []).map((p) => [p.name, p.id]));
    for (const r of rows) {
      if (!r.player_id && r.player_name && byName.has(r.player_name)) {
        r.player_id = byName.get(r.player_name)!;
      }
    }
  }

  const { error, count } = await supabase
    .from("raw_player_stats")
    .upsert(rows, {
      onConflict: "match_id,player_id,source",
      ignoreDuplicates: false,
      count: "exact",
    });
  if (error) {
    log.error("upsertRawStats failed", { error: error.message, sample: rows[0] });
    return 0;
  }
  return count ?? rows.length;
}
