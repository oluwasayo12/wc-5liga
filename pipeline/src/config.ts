import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function required(name: string): string {
  const v = process.env[name];
  if (!v || v.length === 0) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v;
}

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  if (Number.isNaN(n)) throw new Error(`Env var ${name} must be a number`);
  return n;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined) return fallback;
  return v === "true" || v === "1";
}

export const config = {
  env: process.env.NODE_ENV ?? "development",
  logLevel: process.env.LOG_LEVEL ?? "info",

  supabase: {
    url: required("SUPABASE_URL"),
    serviceKey: required("SUPABASE_SERVICE_KEY"),
  },

  apiFootball: {
    key: process.env.API_FOOTBALL_KEY ?? "",
    host: process.env.API_FOOTBALL_HOST ?? "v3.football.api-sports.io",
    eplId: num("EPL_COMPETITION_ID", 39),
    laligaId: num("LALIGA_COMPETITION_ID", 140),
    season: num("CURRENT_SEASON", new Date().getFullYear()),
  },

  scheduler: {
    livePollIntervalMins: num("LIVE_POLL_INTERVAL_MINS", 5),
    postMatchIntervalMins: num("POST_MATCH_INTERVAL_MINS", 10),
    preMatchIntervalMins: num("PRE_MATCH_INTERVAL_MINS", 30),
    scheduleSyncCron: process.env.SCHEDULE_SYNC_CRON ?? "0 6 * * *",
    gameweekFinalCron: process.env.GAMEWEEK_FINAL_CRON ?? "0 3 * * *",
  },

  scraper: {
    userAgent:
      process.env.SCRAPER_USER_AGENT ??
      "Mozilla/5.0 (compatible; 5LigaPipeline/0.1)",
    timeoutMs: num("SCRAPER_TIMEOUT_MS", 30_000),
    enableFbref: bool("ENABLE_FBREF", true),
    enableSofascore: bool("ENABLE_SOFASCORE", true),
    enableWhoscored: bool("ENABLE_WHOSCORED", true),
  },

  // OPTA mode — when true, all other collectors are disabled and the
  // file watcher in src/collectors/optaF22.ts becomes the sole source.
  opta: {
    enabled: bool("USE_OPTA", false),
    feedDir: process.env.OPTA_FEED_DIR ?? "./opta-feeds",
    pollIntervalMs: num("OPTA_POLL_INTERVAL_MS", 60_000),
  },

  // Source priority — lower wins when merging conflicts (1 = best).
  sourcePriority: {
    api_football: 1,
    fbref: 2,
    sofascore: 3,
    whoscored: 4,
  } as const,

  leagues: [
    { code: "EPL", apiFootballId: 0, name: "Premier League" },
    { code: "LALIGA", apiFootballId: 0, name: "La Liga" },
  ],
};

// patch the league IDs after construction so the values come from env
config.leagues[0].apiFootballId = config.apiFootball.eplId;
config.leagues[1].apiFootballId = config.apiFootball.laligaId;

export type AppConfig = typeof config;
