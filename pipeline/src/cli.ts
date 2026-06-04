/**
 * One-shot CLI runner. Useful for testing a single job locally:
 *   pnpm run-once schedule_sync
 *   pnpm run-once live_poll
 *   pnpm run-once post_match
 *   pnpm run-once pre_match
 *   pnpm run-once gameweek_final
 */
import { logger } from "./logger";
import { runScheduleSync } from "./jobs/scheduleSync";
import { runPreMatchActivation } from "./jobs/preMatchActivation";
import { runLivePoll } from "./jobs/livePoll";
import { runPostMatchCollection } from "./jobs/postMatchCollection";
import { runGameweekFinaliser } from "./jobs/gameweekFinaliser";
import { closeBrowser } from "./sources/playwrightBase";

const jobs: Record<string, () => Promise<void>> = {
  schedule_sync: runScheduleSync,
  pre_match: runPreMatchActivation,
  live_poll: runLivePoll,
  post_match: runPostMatchCollection,
  gameweek_final: runGameweekFinaliser,
};

async function main() {
  const name = process.argv[2];
  if (!name || !(name in jobs)) {
    logger.error(`Unknown or missing job. Use one of: ${Object.keys(jobs).join(", ")}`);
    process.exit(2);
  }
  logger.info("Running one-shot job", { job: name });
  try {
    await jobs[name]();
  } finally {
    await closeBrowser();
  }
}

main().catch((err) => {
  logger.error("CLI failed", { err: err.message, stack: err.stack });
  process.exit(1);
});
