/**
 * Opta file watcher — only runs when USE_OPTA=true. Polls the configured
 * feed directory for new XML files, parses them, and moves them into a
 * `processed/` sub-folder so they're not re-processed on the next tick.
 */
import { promises as fs } from "fs";
import path from "path";
import { config } from "../config";
import { child } from "../logger";
import { startRun, finishRun } from "../runs";
import { parseOptaF22DailyFile } from "../collectors/optaF22";

const log = child("opta-watcher");

let watching = false;
let timer: NodeJS.Timeout | null = null;
const inflight = new Set<string>();

async function ensureDir(dir: string) {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch {
    /* swallow */
  }
}

async function tick() {
  const dir = config.opta.feedDir;
  await ensureDir(dir);
  await ensureDir(path.join(dir, "processed"));
  await ensureDir(path.join(dir, "failed"));

  let files: string[];
  try {
    files = await fs.readdir(dir);
  } catch (err) {
    log.error("Cannot read Opta feed dir", {
      dir,
      error: (err as Error).message,
    });
    return;
  }
  const xmlFiles = files.filter((f) => f.toLowerCase().endsWith(".xml"));
  if (xmlFiles.length === 0) return;

  for (const filename of xmlFiles) {
    if (inflight.has(filename)) continue;
    inflight.add(filename);
    const fullPath = path.join(dir, filename);
    const run = await startRun({ run_type: "post_match", league: null });
    try {
      const result = await parseOptaF22DailyFile(fullPath);
      run.attempted.push("opta_f22" as never);
      run.succeeded.push("opta_f22" as never);
      run.playersUpdated = result.rowsUpserted;
      await finishRun(run, "success");
      await fs.rename(fullPath, path.join(dir, "processed", filename));
      log.info("Opta file processed → moved to processed/", {
        filename,
        rows: result.rowsUpserted,
      });
    } catch (err) {
      const msg = (err as Error).message;
      log.error("Opta file failed → moved to failed/", { filename, error: msg });
      await finishRun(run, "failed", msg);
      try {
        await fs.rename(fullPath, path.join(dir, "failed", filename));
      } catch {
        /* leave in place if move fails */
      }
    } finally {
      inflight.delete(filename);
    }
  }
}

export function startOptaWatcher(): void {
  if (watching) return;
  watching = true;
  log.info("OPTA mode active — file watcher started", {
    dir: config.opta.feedDir,
    intervalMs: config.opta.pollIntervalMs,
  });
  // first sweep immediately, then on interval
  void tick();
  timer = setInterval(() => {
    void tick();
  }, config.opta.pollIntervalMs);
}

export function stopOptaWatcher(): void {
  if (timer) clearInterval(timer);
  timer = null;
  watching = false;
}
