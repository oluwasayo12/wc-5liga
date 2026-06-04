import cron, { ScheduledTask } from "node-cron";
import { config } from "./config";
import { child } from "./logger";
import { runScheduleSync } from "./jobs/scheduleSync";
import { runPreMatchActivation } from "./jobs/preMatchActivation";
import { runLivePoll } from "./jobs/livePoll";
import { runPostMatchCollection } from "./jobs/postMatchCollection";
import { runGameweekFinaliser } from "./jobs/gameweekFinaliser";
import { startOptaWatcher } from "./jobs/optaWatcher";

const log = child("scheduler");

interface JobDef {
  name: string;
  expression: string;
  fn: () => Promise<void>;
}

const inflight = new Set<string>();

async function runGuarded(job: JobDef) {
  if (inflight.has(job.name)) {
    log.warn("Skipping tick — previous run still in flight", { job: job.name });
    return;
  }
  inflight.add(job.name);
  const t0 = Date.now();
  log.info("Job tick start", { job: job.name });
  try {
    await job.fn();
  } catch (err) {
    log.error("Job tick failed", { job: job.name, err: (err as Error).message });
  } finally {
    inflight.delete(job.name);
    log.info("Job tick end", { job: job.name, ms: Date.now() - t0 });
  }
}

export function startScheduler(): ScheduledTask[] {
  // ---- OPTA MODE ----
  // When USE_OPTA=true we shut off every API/scraper-based collector and
  // delegate all data collection to the Opta F22 file watcher. Only the
  // gameweek finaliser keeps running, because it just rolls up whatever
  // raw_player_stats rows the watcher has already inserted.
  if (config.opta.enabled) {
    log.info(
      "5Liga pipeline running in OPTA MODE — all scoring from Opta F22 feed",
    );
    startOptaWatcher();
    const optaJobs: JobDef[] = [
      {
        name: "gameweek_final",
        expression: config.scheduler.gameweekFinalCron,
        fn: runGameweekFinaliser,
      },
    ];
    const tasks: ScheduledTask[] = [];
    for (const j of optaJobs) {
      if (!cron.validate(j.expression)) {
        log.error("Invalid cron expression — skipping job", {
          job: j.name,
          expression: j.expression,
        });
        continue;
      }
      log.info("Registering job (OPTA mode)", {
        job: j.name,
        expression: j.expression,
      });
      tasks.push(cron.schedule(j.expression, () => runGuarded(j)));
    }
    return tasks;
  }

  // ---- FALLBACK MODE (API-Football + scrapers) ----
  const everyN = (mins: number) => `*/${mins} * * * *`;

  const jobs: JobDef[] = [
    { name: "schedule_sync", expression: config.scheduler.scheduleSyncCron, fn: runScheduleSync },
    {
      name: "pre_match",
      expression: everyN(config.scheduler.preMatchIntervalMins),
      fn: runPreMatchActivation,
    },
    {
      name: "live_poll",
      expression: everyN(config.scheduler.livePollIntervalMins),
      fn: runLivePoll,
    },
    {
      name: "post_match",
      expression: everyN(config.scheduler.postMatchIntervalMins),
      fn: runPostMatchCollection,
    },
    {
      name: "gameweek_final",
      expression: config.scheduler.gameweekFinalCron,
      fn: runGameweekFinaliser,
    },
  ];

  const tasks: ScheduledTask[] = [];
  for (const j of jobs) {
    if (!cron.validate(j.expression)) {
      log.error("Invalid cron expression — skipping job", { job: j.name, expression: j.expression });
      continue;
    }
    log.info("Registering job", { job: j.name, expression: j.expression });
    tasks.push(cron.schedule(j.expression, () => runGuarded(j)));
  }
  return tasks;
}
