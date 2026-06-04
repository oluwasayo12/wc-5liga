/**
 * Web scraper collectors for the 5liga-pipeline.
 *
 * Provides three scrapers (FBref, Sofascore, WhoScored) plus a polite
 * request scheduler shared across them:
 *   - 1 req/sec per domain
 *   - Rotating UA pool (3 strings)
 *   - 2–5s random delay between page loads
 *   - robots.txt check (per domain, cached)
 *   - Per-domain failure backoff: 3 strikes → 30 minute lockout
 *
 * Public surface:
 *   - scrapeFBref(args)
 *   - scrapeSofascore(args)
 *   - scrapeWhoScored(args)
 *   - runAllScrapers(matchId, league, gameweek, opts) → orchestration summary
 *
 * Each scraper persists raw rows via storage/rawStats.upsertRawStats and
 * logs scrape attempts to pipeline_runs through the supplied RunHandle.
 */
import axios from "axios";
import { config } from "../config";
import { child } from "../logger";
import { withPage } from "../sources/playwrightBase";
import { upsertRawStats } from "../storage/rawStats";
import { attemptSource, succeedSource, type RunHandle } from "../runs";
import type { RawPlayerStat, SourceName } from "../types";

const log = child("scrapers");

// ---------------------------------------------------------------- UA rotation
const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
] as const;

let _uaCursor = 0;
function nextUserAgent(): string {
  const ua = USER_AGENTS[_uaCursor % USER_AGENTS.length];
  _uaCursor += 1;
  return ua;
}

// ----------------------------------------------------------- Politeness gate
const MIN_GAP_MS = 1000; // 1 req/sec/domain
const lastHitAt = new Map<string, number>();

const failStreak = new Map<string, number>();
const backoffUntil = new Map<string, number>();
const FAIL_STRIKES = 3;
const BACKOFF_MS = 30 * 60_000;

function domainOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

async function gate(url: string): Promise<void> {
  const d = domainOf(url);
  const blockedUntil = backoffUntil.get(d) ?? 0;
  if (Date.now() < blockedUntil) {
    const wait = blockedUntil - Date.now();
    throw new Error(`Backoff active for ${d} (${Math.round(wait / 1000)}s left)`);
  }
  const last = lastHitAt.get(d) ?? 0;
  const sinceLast = Date.now() - last;
  if (sinceLast < MIN_GAP_MS) await sleep(MIN_GAP_MS - sinceLast);
  // 2–5s jitter on top of the gap to look human
  await sleep(2000 + Math.floor(Math.random() * 3000));
  lastHitAt.set(d, Date.now());
}

function recordSuccess(url: string) {
  failStreak.delete(domainOf(url));
}

function recordFailure(url: string) {
  const d = domainOf(url);
  const n = (failStreak.get(d) ?? 0) + 1;
  failStreak.set(d, n);
  if (n >= FAIL_STRIKES) {
    backoffUntil.set(d, Date.now() + BACKOFF_MS);
    failStreak.delete(d);
    log.warn("Domain put into backoff", { domain: d, minutes: BACKOFF_MS / 60000 });
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ----------------------------------------------------------- robots.txt cache
interface RobotsCache {
  fetchedAt: number;
  rules: { ua: string; disallow: string[] }[];
}
const robotsByDomain = new Map<string, RobotsCache>();
const ROBOTS_TTL_MS = 24 * 60 * 60_000;

async function loadRobots(domain: string): Promise<RobotsCache> {
  const cached = robotsByDomain.get(domain);
  if (cached && Date.now() - cached.fetchedAt < ROBOTS_TTL_MS) return cached;
  try {
    const { data } = await axios.get(`https://${domain}/robots.txt`, {
      timeout: 10_000,
      headers: { "User-Agent": nextUserAgent() },
      validateStatus: () => true,
    });
    const rules = parseRobots(typeof data === "string" ? data : "");
    const c = { fetchedAt: Date.now(), rules };
    robotsByDomain.set(domain, c);
    return c;
  } catch {
    const c = { fetchedAt: Date.now(), rules: [] };
    robotsByDomain.set(domain, c);
    return c;
  }
}

function parseRobots(body: string): RobotsCache["rules"] {
  const out: RobotsCache["rules"] = [];
  let current: { ua: string; disallow: string[] } | null = null;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = (k ?? "").trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      if (current) out.push(current);
      current = { ua: value.toLowerCase(), disallow: [] };
    } else if (key === "disallow" && current) {
      if (value) current.disallow.push(value);
    }
  }
  if (current) out.push(current);
  return out;
}

async function isAllowed(url: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const robots = await loadRobots(parsed.host);
  if (!robots.rules.length) return true; // no robots.txt or unparseable → permissive
  const path = parsed.pathname + (parsed.search ?? "");
  const applicable = robots.rules.find((r) => r.ua === "*") ?? robots.rules[0];
  return !applicable.disallow.some((rule) => rule && path.startsWith(rule));
}

// ============================================================ shared types
export interface ScraperMeta {
  matchId: string; // our internal/external match id used to key raw_player_stats
  league: string;
  season: string;
  gameweek: number | null;
  isFinal: boolean;
}

export interface ScraperResult {
  source: SourceName;
  status: "ok" | "failed" | "skipped";
  url?: string;
  responseMs?: number;
  playersCollected: number;
  error?: string;
}

// ============================================================ FBref scraper
export interface FBrefArgs extends ScraperMeta {
  /** Direct FBref match-report URL (preferred). */
  matchReportUrl?: string;
  /** Or schedule-page URL + a hint for find-by-team. */
  scheduleUrl?: string;
  homeTeam?: string;
  awayTeam?: string;
}

export async function scrapeFBref(args: FBrefArgs, handle?: RunHandle): Promise<ScraperResult> {
  if (!config.scraper.enableFbref) {
    return { source: "fbref", status: "skipped", playersCollected: 0 };
  }
  if (handle) attemptSource(handle, "fbref");
  const t0 = Date.now();
  let url = args.matchReportUrl ?? "";
  try {
    if (!url && args.scheduleUrl) {
      url = await resolveFBrefMatchReport(args);
    }
    if (!url) throw new Error("No FBref match report URL or resolvable schedule");

    if (!(await isAllowed(url))) {
      log.warn("FBref scrape blocked by robots.txt", { url });
      return { source: "fbref", status: "skipped", url, playersCollected: 0 };
    }
    await gate(url);

    const rows = await withPage(async (page) => {
      await page.context().setExtraHTTPHeaders({ "User-Agent": nextUserAgent() });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      return await page.$$eval(
        "table[id^='stats_'][id$='_summary'] tbody tr, table[id^='keeper_stats_'] tbody tr",
        (trs) =>
          trs.map((tr) => {
            const cell = (k: string) =>
              tr.querySelector(`[data-stat='${k}']`)?.textContent?.trim() ?? "";
            return {
              player: cell("player"),
              minutes: cell("minutes"),
              goals: cell("goals"),
              assists: cell("assists"),
              yellows: cell("cards_yellow"),
              reds: cell("cards_red"),
              own_goals: cell("own_goals"),
              gk_saves: cell("gk_saves"),
              gk_goals_against: cell("gk_goals_against"),
              club:
                tr
                  .closest("table")
                  ?.getAttribute("id")
                  ?.replace("stats_", "")
                  .replace("keeper_stats_", "")
                  .replace("_summary", "") ?? "",
            };
          }),
      );
    });

    const out: RawPlayerStat[] = rows
      .filter((r) => r.player)
      .map((r) => {
        const minutes = toInt(r.minutes);
        const conceded = toInt(r.gk_goals_against);
        return {
          match_id: args.matchId,
          player_id: null,
          player_name: r.player,
          club: r.club,
          league: args.league,
          season: args.season,
          gameweek: args.gameweek,
          source: "fbref" as const,
          source_priority: config.sourcePriority.fbref,
          mins_played: minutes,
          goals: toInt(r.goals),
          assists: toInt(r.assists),
          clean_sheet: minutes >= 60 && conceded === 0,
          saves: toInt(r.gk_saves),
          penalty_saves: 0,
          penalty_misses: 0,
          goals_conceded: conceded,
          yellow_cards: toInt(r.yellows),
          red_cards: toInt(r.reds),
          own_goals: toInt(r.own_goals),
          is_final: args.isFinal,
          raw_json: r,
        };
      });

    const upserted = await upsertRawStats(out);
    if (upserted > 0 && handle) succeedSource(handle, "fbref");
    recordSuccess(url);
    const ms = Date.now() - t0;
    log.info("FBref scrape ok", { url, ms, players: upserted });
    return { source: "fbref", status: "ok", url, responseMs: ms, playersCollected: upserted };
  } catch (err) {
    if (url) recordFailure(url);
    const message = (err as Error).message;
    log.warn("FBref scrape failed", { url, err: message });
    return {
      source: "fbref",
      status: "failed",
      url,
      responseMs: Date.now() - t0,
      playersCollected: 0,
      error: message,
    };
  }
}

async function resolveFBrefMatchReport(args: FBrefArgs): Promise<string> {
  if (!args.scheduleUrl || !args.homeTeam || !args.awayTeam) return "";
  if (!(await isAllowed(args.scheduleUrl))) return "";
  await gate(args.scheduleUrl);
  return await withPage(async (page) => {
    await page.context().setExtraHTTPHeaders({ "User-Agent": nextUserAgent() });
    await page.goto(args.scheduleUrl!, { waitUntil: "domcontentloaded" });
    const href = await page.$$eval(
      "table.stats_table tbody tr",
      (trs, names) => {
        const [home, away] = names as [string, string];
        for (const tr of trs) {
          const homeCell = tr.querySelector("[data-stat='home_team']")?.textContent?.trim() ?? "";
          const awayCell = tr.querySelector("[data-stat='away_team']")?.textContent?.trim() ?? "";
          if (homeCell.toLowerCase() === home.toLowerCase() && awayCell.toLowerCase() === away.toLowerCase()) {
            const link = tr.querySelector("[data-stat='match_report'] a") as HTMLAnchorElement | null;
            if (link?.href) return link.href;
          }
        }
        return "";
      },
      [args.homeTeam, args.awayTeam],
    );
    return href || "";
  });
}

// ============================================================ Sofascore scraper
export interface SofascoreArgs extends ScraperMeta {
  /** Sofascore numeric event ID. If omitted you must supply fixturePageUrl. */
  eventId?: string;
  /** Sofascore fixture page that contains the numeric event id. */
  fixturePageUrl?: string;
}

export async function scrapeSofascore(
  args: SofascoreArgs,
  handle?: RunHandle,
): Promise<ScraperResult> {
  if (!config.scraper.enableSofascore) {
    return { source: "sofascore", status: "skipped", playersCollected: 0 };
  }
  if (handle) attemptSource(handle, "sofascore");
  const t0 = Date.now();
  let eventId = args.eventId ?? "";
  let lineupsUrl = "";
  try {
    if (!eventId && args.fixturePageUrl) {
      eventId = await resolveSofascoreEventId(args.fixturePageUrl);
    }
    if (!eventId) throw new Error("Missing Sofascore event id");

    lineupsUrl = `https://api.sofascore.com/api/v1/event/${eventId}/lineups`;
    const statsUrl = `https://api.sofascore.com/api/v1/event/${eventId}/statistics`;

    if (!(await isAllowed(lineupsUrl))) {
      log.warn("Sofascore scrape blocked by robots.txt", { url: lineupsUrl });
      return { source: "sofascore", status: "skipped", url: lineupsUrl, playersCollected: 0 };
    }

    await gate(lineupsUrl);
    const lineups = await sofascoreGet(lineupsUrl);
    // Statistics endpoint enriches some metrics; we don't strictly need it,
    // but we do hit it for parity with the spec — failures here are non-fatal.
    let stats: any = null;
    try {
      await gate(statsUrl);
      stats = await sofascoreGet(statsUrl);
    } catch (err) {
      log.debug("Sofascore /statistics failed (continuing with /lineups only)", {
        err: (err as Error).message,
      });
    }

    const out: RawPlayerStat[] = [];
    for (const side of ["home", "away"] as const) {
      const team = lineups?.[side];
      const club = team?.team?.name ?? null;
      for (const p of (team?.players ?? []) as any[]) {
        const s = p.statistics ?? {};
        const minutes = Number(s.minutesPlayed ?? 0);
        const conceded = Number(s.goalsConceded ?? 0);
        out.push({
          match_id: args.matchId,
          player_id: null,
          player_name: p.player?.name ?? null,
          club,
          league: args.league,
          season: args.season,
          gameweek: args.gameweek,
          source: "sofascore",
          source_priority: config.sourcePriority.sofascore,
          mins_played: minutes,
          goals: Number(s.goals ?? 0),
          assists: Number(s.goalAssist ?? 0),
          clean_sheet: minutes >= 60 && conceded === 0,
          saves: Number(s.saves ?? 0),
          penalty_saves: Number(s.penaltySave ?? 0),
          penalty_misses: Number(s.penaltyMiss ?? 0),
          goals_conceded: conceded,
          yellow_cards: Number(s.yellowCard ?? 0),
          red_cards: Number(s.redCard ?? 0),
          own_goals: Number(s.ownGoals ?? 0),
          is_final: args.isFinal,
          raw_json: { player: p, position: p.player?.position, stats },
        });
      }
    }

    const upserted = await upsertRawStats(out);
    if (upserted > 0 && handle) succeedSource(handle, "sofascore");
    recordSuccess(lineupsUrl);
    const ms = Date.now() - t0;
    log.info("Sofascore scrape ok", { url: lineupsUrl, ms, players: upserted });
    return {
      source: "sofascore",
      status: "ok",
      url: lineupsUrl,
      responseMs: ms,
      playersCollected: upserted,
    };
  } catch (err) {
    if (lineupsUrl) recordFailure(lineupsUrl);
    const message = (err as Error).message;
    log.warn("Sofascore scrape failed", { eventId, err: message });
    return {
      source: "sofascore",
      status: "failed",
      url: lineupsUrl,
      responseMs: Date.now() - t0,
      playersCollected: 0,
      error: message,
    };
  }
}

async function sofascoreGet(url: string): Promise<any> {
  const { data } = await axios.get(url, {
    timeout: 20_000,
    headers: {
      "User-Agent": nextUserAgent(),
      Accept: "application/json,text/plain,*/*",
    },
  });
  return data;
}

async function resolveSofascoreEventId(fixturePageUrl: string): Promise<string> {
  if (!(await isAllowed(fixturePageUrl))) return "";
  await gate(fixturePageUrl);
  // Sofascore fixture URLs follow the pattern .../event/<digits>... or contain
  // `id=<digits>` in their canonical link. Try the URL itself first.
  const direct = fixturePageUrl.match(/\/(\d{6,})\b/);
  if (direct) return direct[1];
  return await withPage(async (page) => {
    await page.context().setExtraHTTPHeaders({ "User-Agent": nextUserAgent() });
    await page.goto(fixturePageUrl, { waitUntil: "domcontentloaded" });
    const html = await page.content();
    const m = html.match(/"event"\s*:\s*\{\s*"id"\s*:\s*(\d+)/);
    return m ? m[1] : "";
  });
}

// ============================================================ WhoScored scraper
export interface WhoScoredArgs extends ScraperMeta {
  /** WhoScored match-centre URL. */
  matchCentreUrl: string;
}

export async function scrapeWhoScored(
  args: WhoScoredArgs,
  handle?: RunHandle,
): Promise<ScraperResult> {
  if (!config.scraper.enableWhoscored) {
    return { source: "whoscored", status: "skipped", playersCollected: 0 };
  }
  if (handle) attemptSource(handle, "whoscored");
  const t0 = Date.now();
  const url = args.matchCentreUrl;
  try {
    if (!url) throw new Error("Missing WhoScored match centre URL");
    if (!(await isAllowed(url))) {
      log.warn("WhoScored scrape blocked by robots.txt", { url });
      return { source: "whoscored", status: "skipped", url, playersCollected: 0 };
    }
    await gate(url);

    const rows = await withPage(async (page) => {
      await page.context().setExtraHTTPHeaders({ "User-Agent": nextUserAgent() });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page
        .waitForSelector("#live-player-home-stats, #live-player-away-stats", { timeout: 20_000 })
        .catch(() => undefined);
      return await page.$$eval(
        "#live-player-home-stats tr, #live-player-away-stats tr",
        (trs) =>
          trs
            .map((tr) => {
              const cells = Array.from(tr.querySelectorAll("td")).map((c) =>
                (c.textContent ?? "").trim(),
              );
              const name =
                tr.querySelector(".player-link, a.player-link")?.textContent?.trim() ?? "";
              // WhoScored shows rating in a column with class 'rating'.
              const rating =
                tr.querySelector(".rating")?.textContent?.trim() ?? "";
              const teamSection =
                tr.closest("#live-player-home-stats") ? "home" : "away";
              return { name, cells, rating, teamSection };
            })
            .filter((r) => r.name),
      );
    });

    const out: RawPlayerStat[] = rows.map((r) => {
      const minutes =
        parseInt(r.cells.find((c) => /^\d{1,3}$/.test(c)) ?? "0", 10) || 0;
      return {
        match_id: args.matchId,
        player_id: null,
        player_name: r.name,
        club: null,
        league: args.league,
        season: args.season,
        gameweek: args.gameweek,
        source: "whoscored" as const,
        source_priority: config.sourcePriority.whoscored,
        mins_played: minutes,
        goals: 0,
        assists: 0,
        clean_sheet: false,
        saves: 0,
        penalty_saves: 0,
        penalty_misses: 0,
        goals_conceded: 0,
        yellow_cards: 0,
        red_cards: 0,
        own_goals: 0,
        is_final: args.isFinal,
        raw_json: { rating: r.rating, teamSection: r.teamSection, cells: r.cells },
      };
    });

    const upserted = await upsertRawStats(out);
    if (upserted > 0 && handle) succeedSource(handle, "whoscored");
    recordSuccess(url);
    const ms = Date.now() - t0;
    log.info("WhoScored scrape ok", { url, ms, players: upserted });
    return {
      source: "whoscored",
      status: "ok",
      url,
      responseMs: ms,
      playersCollected: upserted,
    };
  } catch (err) {
    recordFailure(url);
    const message = (err as Error).message;
    log.warn("WhoScored scrape failed", { url, err: message });
    return {
      source: "whoscored",
      status: "failed",
      url,
      responseMs: Date.now() - t0,
      playersCollected: 0,
      error: message,
    };
  }
}

// ============================================================ Orchestration
export interface RunAllScrapersOptions {
  fbref?: Omit<FBrefArgs, keyof ScraperMeta>;
  sofascore?: Omit<SofascoreArgs, keyof ScraperMeta>;
  whoscored?: Omit<WhoScoredArgs, keyof ScraperMeta>;
  season?: string;
  isFinal?: boolean;
  handle?: RunHandle;
}

export interface RunAllScrapersSummary {
  fbref: "ok" | "failed" | "skipped";
  sofascore: "ok" | "failed" | "skipped";
  whoscored: "ok" | "failed" | "skipped";
  players_collected: number;
  details: ScraperResult[];
}

/**
 * Orchestrates all three scrapers for a single match.
 *   1. FBref first (most reliable post-match)
 *   2. Sofascore in parallel with WhoScored kickoff (light load), but we
 *      explicitly start Sofascore second so it overlaps with FBref completion.
 *   3. WhoScored last (most likely to be blocked).
 *
 * The orchestrator never throws — failures are captured per-scraper and the
 * function continues with the remaining sources.
 */
export async function runAllScrapers(
  matchId: string,
  league: string,
  gameweek: number | null,
  opts: RunAllScrapersOptions = {},
): Promise<RunAllScrapersSummary> {
  const meta: ScraperMeta = {
    matchId,
    league,
    season: opts.season ?? String(config.apiFootball.season),
    gameweek,
    isFinal: opts.isFinal ?? true,
  };

  // Step 1 — FBref synchronously
  const fbrefResult = opts.fbref
    ? await scrapeFBref({ ...meta, ...opts.fbref }, opts.handle)
    : ({ source: "fbref", status: "skipped", playersCollected: 0 } as ScraperResult);

  // Step 2 — Sofascore in parallel with WhoScored
  const sofascorePromise = opts.sofascore
    ? scrapeSofascore({ ...meta, ...opts.sofascore }, opts.handle)
    : Promise.resolve<ScraperResult>({
        source: "sofascore",
        status: "skipped",
        playersCollected: 0,
      });

  const whoscoredPromise = opts.whoscored
    ? scrapeWhoScored({ ...meta, ...opts.whoscored }, opts.handle)
    : Promise.resolve<ScraperResult>({
        source: "whoscored",
        status: "skipped",
        playersCollected: 0,
      });

  const [sofascoreResult, whoscoredResult] = await Promise.all([
    sofascorePromise,
    whoscoredPromise,
  ]);

  const details = [fbrefResult, sofascoreResult, whoscoredResult];
  const players_collected = details.reduce((n, r) => n + r.playersCollected, 0);

  if (opts.handle) {
    opts.handle.playersUpdated += players_collected;
  }

  return {
    fbref: fbrefResult.status,
    sofascore: sofascoreResult.status,
    whoscored: whoscoredResult.status,
    players_collected,
    details,
  };
}

// ----------------------------------------------------------------- helpers
function toInt(s: string): number {
  const n = parseInt((s ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

// Exposed for tests
export const __testing__ = {
  parseRobots,
  isAllowed,
  nextUserAgent,
  domainOf,
};
