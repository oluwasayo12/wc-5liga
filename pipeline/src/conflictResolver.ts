/**
 * Conflict resolver — scans a (player, match) row group for stat
 * disagreements that warrant human review and persists each one to the
 * `data_conflicts` table with status='pending'.
 *
 * Flag rules:
 *   • goals: any pair of sources differs by more than 1
 *   • clean_sheet: one source true, another false (only meaningful if the
 *     match has a known score)
 *   • red_card: one source reports >0, another reports 0
 *   • mins_played: any pair of sources differs by more than 15 minutes
 *
 * The table has a partial unique index on (player_id, match_id, field)
 * WHERE status='pending', so re-running the detector is idempotent.
 */
import type { RawPlayerStat, SourceName } from "./types";
import { supabase } from "./db";
import { logger } from "./logger";

export interface ConflictRow {
  player_id: string;
  match_id: string;
  gameweek_id?: string | null;
  field: string;
  source_a: SourceName;
  value_a: unknown;
  source_b: SourceName;
  value_b: unknown;
}

export interface MatchScoreContext {
  /** True if we have confirmed home + away score for this match. */
  hasScore: boolean;
}

function pairs<T>(arr: T[]): Array<[T, T]> {
  const out: Array<[T, T]> = [];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      out.push([arr[i], arr[j]]);
    }
  }
  return out;
}

export function detectConflicts(
  player_id: string,
  match_id: string,
  rows: RawPlayerStat[],
  opts?: { gameweek_id?: string | null; matchScore?: MatchScoreContext },
): ConflictRow[] {
  if (rows.length < 2) return [];
  const out: ConflictRow[] = [];
  const base = { player_id, match_id, gameweek_id: opts?.gameweek_id ?? null };

  for (const [a, b] of pairs(rows)) {
    // goals — disagree by more than 1
    if (Math.abs((a.goals ?? 0) - (b.goals ?? 0)) > 1) {
      out.push({
        ...base,
        field: "goals",
        source_a: a.source,
        value_a: a.goals,
        source_b: b.source,
        value_b: b.goals,
      });
    }

    // clean_sheet — bool disagreement, only if the match has a known score
    if (
      a.clean_sheet !== b.clean_sheet &&
      opts?.matchScore?.hasScore === true
    ) {
      out.push({
        ...base,
        field: "clean_sheet",
        source_a: a.source,
        value_a: a.clean_sheet,
        source_b: b.source,
        value_b: b.clean_sheet,
      });
    }

    // red_card — one >0, the other 0
    if (
      ((a.red_cards ?? 0) > 0 && (b.red_cards ?? 0) === 0) ||
      ((b.red_cards ?? 0) > 0 && (a.red_cards ?? 0) === 0)
    ) {
      out.push({
        ...base,
        field: "red_cards",
        source_a: a.source,
        value_a: a.red_cards,
        source_b: b.source,
        value_b: b.red_cards,
      });
    }

    // mins_played — disagree by more than 15 minutes
    if (Math.abs((a.mins_played ?? 0) - (b.mins_played ?? 0)) > 15) {
      out.push({
        ...base,
        field: "mins_played",
        source_a: a.source,
        value_a: a.mins_played,
        source_b: b.source,
        value_b: b.mins_played,
      });
    }
  }

  return out;
}

/**
 * Persist conflicts. Uses the partial unique index
 * (player_id, match_id, field) WHERE status='pending' to avoid duplicates;
 * we delete-then-insert any pending row for that key.
 */
export async function persistConflicts(conflicts: ConflictRow[]): Promise<number> {
  if (conflicts.length === 0) return 0;

  // Clear any existing pending rows for the same (player, match, field)
  // so we always have the freshest value pair on file.
  const keys = conflicts.map((c) => ({
    player_id: c.player_id,
    match_id: c.match_id,
    field: c.field,
  }));
  for (const k of keys) {
    await supabase
      .from("data_conflicts")
      .delete()
      .eq("player_id", k.player_id)
      .eq("match_id", k.match_id)
      .eq("field", k.field)
      .eq("status", "pending");
  }

  const rows = conflicts.map((c) => ({
    player_id: c.player_id,
    match_id: c.match_id,
    gameweek_id: c.gameweek_id ?? null,
    field: c.field,
    source_a: c.source_a,
    value_a: c.value_a as unknown as object,
    source_b: c.source_b,
    value_b: c.value_b as unknown as object,
    status: "pending" as const,
  }));
  const { error, count } = await supabase
    .from("data_conflicts")
    .insert(rows, { count: "exact" });
  if (error) {
    logger.warn("data_conflicts insert failed", { error: error.message });
    return 0;
  }
  return count ?? rows.length;
}

/** Convenience: detect + persist in one call. Returns the count persisted. */
export async function flagAndPersist(
  player_id: string,
  match_id: string,
  rows: RawPlayerStat[],
  opts?: { gameweek_id?: string | null; matchScore?: MatchScoreContext },
): Promise<number> {
  const conflicts = detectConflicts(player_id, match_id, rows, opts);
  if (conflicts.length === 0) return 0;
  return persistConflicts(conflicts);
}
