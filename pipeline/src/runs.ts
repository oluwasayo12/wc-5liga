import { supabase } from "./db";
import { child } from "./logger";
import type { PipelineRunInput, RunStatus, SourceName } from "./types";

const log = child("runs");

export interface RunHandle {
  id: string;
  startedAt: number;
  attempted: SourceName[];
  succeeded: SourceName[];
  playersUpdated: number;
  entriesScored: number;
}

export async function startRun(input: PipelineRunInput): Promise<RunHandle> {
  const { data, error } = await supabase
    .from("pipeline_runs")
    .insert({
      run_type: input.run_type,
      league: input.league ?? null,
      gameweek: input.gameweek ?? null,
      match_id: input.match_id ?? null,
      status: "running",
    })
    .select("id")
    .single();
  if (error || !data) {
    log.error("Failed to start run", { error: error?.message, input });
    return {
      id: "00000000-0000-0000-0000-000000000000",
      startedAt: Date.now(),
      attempted: [],
      succeeded: [],
      playersUpdated: 0,
      entriesScored: 0,
    };
  }
  return {
    id: data.id,
    startedAt: Date.now(),
    attempted: [],
    succeeded: [],
    playersUpdated: 0,
    entriesScored: 0,
  };
}

export function attemptSource(handle: RunHandle, source: SourceName) {
  if (!handle.attempted.includes(source)) handle.attempted.push(source);
}

export function succeedSource(handle: RunHandle, source: SourceName) {
  if (!handle.succeeded.includes(source)) handle.succeeded.push(source);
}

export async function finishRun(
  handle: RunHandle,
  status: RunStatus,
  errorMessage?: string,
): Promise<void> {
  const duration = Date.now() - handle.startedAt;
  const { error } = await supabase
    .from("pipeline_runs")
    .update({
      status,
      sources_attempted: handle.attempted,
      sources_succeeded: handle.succeeded,
      players_updated: handle.playersUpdated,
      entries_scored: handle.entriesScored,
      duration_ms: duration,
      error_message: errorMessage ?? null,
      completed_at: new Date().toISOString(),
    })
    .eq("id", handle.id);
  if (error) log.error("Failed to finalise run", { id: handle.id, error: error.message });
}
