/**
 * Normaliser — merges multiple raw_player_stats rows for the same
 * (player, match) into a single NormalisedStats record.
 *
 * Resolution rules (per spec):
 *   1. Group by player_id + match_id.
 *   2. For numeric "primary" fields (mins_played, saves, penalty_saves,
 *      penalty_misses, goals_conceded, own_goals), prefer the row with the
 *      highest priority (lowest source_priority number) where is_final=true,
 *      then any priority=1, then 2, then 3.
 *   3. For boolean clean_sheet: TRUE if ANY source reports true.
 *   4. For goals & assists (counts): if the spread between sources is >1,
 *      pick the LOWEST value (conservative — don't over-award points).
 *      Otherwise prefer the priority-ordered value.
 *   5. For yellow_cards & red_cards: pick the HIGHEST value (strict —
 *      we never want to miss a deduction).
 *
 * Every per-field decision is appended to a `normalisation_log` row so
 * staff can audit how the merged number was produced.
 */
import type { RawPlayerStat, SourceName } from "./types";
import { supabase } from "./db";
import { logger } from "./logger";

export interface NormalisedStats {
  player_id: string;
  match_id: string;
  gameweek_id?: string | null;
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
  sources_used: SourceName[];
  is_final: boolean;
}

interface ResolutionLog {
  player_id: string;
  match_id: string;
  gameweek_id?: string | null;
  field: string;
  values_seen: Array<{ source: SourceName; value: unknown; is_final: boolean }>;
  value_chosen: unknown;
  reason: string;
}

const NUMERIC_PRIMARY_FIELDS = [
  "mins_played",
  "saves",
  "penalty_saves",
  "penalty_misses",
  "goals_conceded",
  "own_goals",
] as const;

type NumericField = (typeof NUMERIC_PRIMARY_FIELDS)[number];

/** Pick a row by source-priority (1 best). Prefers is_final rows within the same priority. */
function pickByPriority(
  rows: RawPlayerStat[],
  field: keyof RawPlayerStat,
): { value: unknown; source: SourceName; reason: string } | null {
  const haveValue = rows.filter(
    (r) => r[field] !== null && r[field] !== undefined,
  );
  if (haveValue.length === 0) return null;

  const sorted = [...haveValue].sort((a, b) => {
    if (a.source_priority !== b.source_priority) {
      return a.source_priority - b.source_priority;
    }
    // same priority — prefer is_final
    return Number(b.is_final) - Number(a.is_final);
  });
  const winner = sorted[0];
  return {
    value: winner[field],
    source: winner.source,
    reason: `priority=${winner.source_priority} (${winner.source})${winner.is_final ? " final" : " live"}`,
  };
}

function resolveNumericPrimary(
  rows: RawPlayerStat[],
  field: NumericField,
  log: ResolutionLog[],
  base: { player_id: string; match_id: string; gameweek_id?: string | null },
): number {
  const seen = rows.map((r) => ({
    source: r.source,
    value: r[field],
    is_final: r.is_final,
  }));
  const picked = pickByPriority(rows, field);
  const value = picked ? Number(picked.value ?? 0) : 0;
  log.push({
    ...base,
    field,
    values_seen: seen,
    value_chosen: value,
    reason: picked ? picked.reason : "no_source_reported",
  });
  return value;
}

function resolveCount(
  rows: RawPlayerStat[],
  field: "goals" | "assists",
  log: ResolutionLog[],
  base: { player_id: string; match_id: string; gameweek_id?: string | null },
): number {
  const values = rows.map((r) => Number(r[field] ?? 0));
  const seen = rows.map((r) => ({
    source: r.source,
    value: r[field],
    is_final: r.is_final,
  }));
  if (values.length === 0) {
    log.push({ ...base, field, values_seen: seen, value_chosen: 0, reason: "no_source_reported" });
    return 0;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  let chosen: number;
  let reason: string;
  if (max - min > 1) {
    chosen = min;
    reason = `disagreement_spread=${max - min} → conservative_min`;
  } else {
    const picked = pickByPriority(rows, field);
    chosen = picked ? Number(picked.value ?? 0) : min;
    reason = picked ? `priority_pick (${picked.reason})` : "fallback_min";
  }
  log.push({ ...base, field, values_seen: seen, value_chosen: chosen, reason });
  return chosen;
}

function resolveCardMax(
  rows: RawPlayerStat[],
  field: "yellow_cards" | "red_cards",
  log: ResolutionLog[],
  base: { player_id: string; match_id: string; gameweek_id?: string | null },
): number {
  const values = rows.map((r) => Number(r[field] ?? 0));
  const seen = rows.map((r) => ({
    source: r.source,
    value: r[field],
    is_final: r.is_final,
  }));
  const chosen = values.length === 0 ? 0 : Math.max(...values);
  log.push({
    ...base,
    field,
    values_seen: seen,
    value_chosen: chosen,
    reason: values.length === 0 ? "no_source_reported" : "strict_max",
  });
  return chosen;
}

function resolveCleanSheet(
  rows: RawPlayerStat[],
  log: ResolutionLog[],
  base: { player_id: string; match_id: string; gameweek_id?: string | null },
): boolean {
  const seen = rows.map((r) => ({
    source: r.source,
    value: r.clean_sheet,
    is_final: r.is_final,
  }));
  const chosen = rows.some((r) => r.clean_sheet === true);
  log.push({
    ...base,
    field: "clean_sheet",
    values_seen: seen,
    value_chosen: chosen,
    reason: chosen ? "any_source_true" : "all_sources_false",
  });
  return chosen;
}

/** Persist resolution decisions to the normalisation_log table. Best-effort. */
async function flushLog(entries: ResolutionLog[]): Promise<void> {
  if (entries.length === 0) return;
  const rows = entries.map((e) => ({
    player_id: e.player_id,
    match_id: e.match_id,
    gameweek_id: e.gameweek_id ?? null,
    field: e.field,
    values_seen: e.values_seen as unknown as object,
    value_chosen: e.value_chosen as unknown as object,
    reason: e.reason,
  }));
  const { error } = await supabase.from("normalisation_log").insert(rows);
  if (error) logger.warn("normalisation_log insert failed", { error: error.message });
}

/**
 * Normalise raw rows for a SINGLE player + match into one record.
 * `rows` should already be filtered to that (player_id, match_id).
 */
export async function normalisePlayer(
  player_id: string,
  match_id: string,
  rows: RawPlayerStat[],
  opts?: { gameweek_id?: string | null; persistLog?: boolean },
): Promise<NormalisedStats | null> {
  if (rows.length === 0) return null;
  const log: ResolutionLog[] = [];
  const base = { player_id, match_id, gameweek_id: opts?.gameweek_id ?? null };

  const numericValues = NUMERIC_PRIMARY_FIELDS.reduce(
    (acc, f) => {
      acc[f] = resolveNumericPrimary(rows, f, log, base);
      return acc;
    },
    {} as Record<NumericField, number>,
  );

  const goals = resolveCount(rows, "goals", log, base);
  const assists = resolveCount(rows, "assists", log, base);
  const clean_sheet = resolveCleanSheet(rows, log, base);
  const yellow_cards = resolveCardMax(rows, "yellow_cards", log, base);
  const red_cards = resolveCardMax(rows, "red_cards", log, base);

  const sources_used = Array.from(new Set(rows.map((r) => r.source)));
  const is_final = rows.some((r) => r.is_final);

  if (opts?.persistLog !== false) {
    await flushLog(log);
  }

  return {
    player_id,
    match_id,
    gameweek_id: opts?.gameweek_id ?? null,
    mins_played: numericValues.mins_played,
    goals,
    assists,
    clean_sheet,
    saves: numericValues.saves,
    penalty_saves: numericValues.penalty_saves,
    penalty_misses: numericValues.penalty_misses,
    goals_conceded: numericValues.goals_conceded,
    yellow_cards,
    red_cards,
    own_goals: numericValues.own_goals,
    sources_used,
    is_final,
  };
}

/**
 * Group a flat list of rows by player_id+match_id and normalise each group.
 * Rows missing a player_id are skipped (they need manual matching first —
 * see unmatched_players table).
 */
export async function normaliseAll(
  rows: RawPlayerStat[],
  opts?: { gameweek_id?: string | null; persistLog?: boolean },
): Promise<NormalisedStats[]> {
  const groups = new Map<string, RawPlayerStat[]>();
  for (const r of rows) {
    if (!r.player_id) continue;
    const key = `${r.player_id}::${r.match_id}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }
  const out: NormalisedStats[] = [];
  for (const [key, group] of groups) {
    const [player_id, match_id] = key.split("::");
    const norm = await normalisePlayer(player_id, match_id, group, opts);
    if (norm) out.push(norm);
  }
  return out;
}
