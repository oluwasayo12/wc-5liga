import { supabase } from "../db";
import { child } from "../logger";
import { startRun, finishRun } from "../runs";

const log = child("pre-match");

/** Flip matches kicking off in the next 2h to status='live' so the live poller picks them up. */
export async function runPreMatchActivation(): Promise<void> {
  const handle = await startRun({ run_type: "pre_match" });
  try {
    const now = new Date();
    const cutoff = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const { data, error } = await supabase
      .from("matches")
      .update({ status: "live", last_updated: now.toISOString() })
      .eq("status", "scheduled")
      .lte("kickoff_time", cutoff.toISOString())
      .gte("kickoff_time", new Date(now.getTime() - 30 * 60 * 1000).toISOString())
      .select("id");
    if (error) throw error;
    handle.playersUpdated = data?.length ?? 0;
    log.info("Pre-match activation", { activated: data?.length ?? 0 });
    await finishRun(handle, "success");
  } catch (err) {
    log.error("Pre-match activation failed", { err: (err as Error).message });
    await finishRun(handle, "failed", (err as Error).message);
  }
}
