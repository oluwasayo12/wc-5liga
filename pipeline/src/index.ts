import { logger } from "./logger";
import { startScheduler } from "./scheduler";
import { closeBrowser } from "./sources/playwrightBase";

async function main() {
  logger.info("5liga-pipeline starting", { pid: process.pid });
  const tasks = startScheduler();
  logger.info("Scheduler online", { jobCount: tasks.length });

  const shutdown = async (signal: string) => {
    logger.info("Shutdown signal received", { signal });
    for (const t of tasks) t.stop();
    await closeBrowser();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("uncaughtException", (err) => logger.error("uncaughtException", { err: err.message, stack: err.stack }));
  process.on("unhandledRejection", (err) => logger.error("unhandledRejection", { err: String(err) }));
}

main().catch((err) => {
  logger.error("Fatal startup error", { err: err.message, stack: err.stack });
  process.exit(1);
});
