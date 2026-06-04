import { config } from "../config";
import { child } from "../logger";
import { startRun, finishRun } from "../runs";
import { collectFixtures } from "../collectors/apiFootball";

const log = child("schedule-sync");

/** Sync upcoming + recent fixtures for EPL and La Liga into matches. */
export async function runScheduleSync(): Promise<void> {
  const handle = await startRun({ run_type: "schedule_sync" });
  let total = 0;
  let anySuccess = false;
  try {
    for (const lg of config.leagues) {
      const result = await collectFixtures(
        lg.code as "EPL" | "LALIGA",
        lg.apiFootballId,
        config.apiFootball.season,
        handle,
      );
      total += result.upserted;
      if (result.upserted > 0) anySuccess = true;
    }
    handle.playersUpdated = total;
    await finishRun(handle, anySuccess || total === 0 ? "success" : "partial");
    log.info("Schedule sync complete", { total });
  } catch (err) {
    log.error("Schedule sync failed", { err: (err as Error).message });
    await finishRun(handle, "failed", (err as Error).message);
  }
}
