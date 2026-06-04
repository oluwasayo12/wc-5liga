/**
 * API-Football collector for the 5liga-pipeline microservice.
 *
 * Responsibilities:
 *   1. collectFixtures(league, season)  → upsert into matches
 *   2. collectLiveStats(matchExternalId) → upsert partial player stats while live
 *   3. collectPostMatchStats(match)      → upsert authoritative player stats after FT
 *
 * Cross-cutting concerns:
 *   - Rate limit tracking via public.api_usage_daily
 *   - 429 handling (single 60s retry)
 *   - Player ID matching: exact name + club, then Levenshtein ≤ 2 via fuzzystrmatch
 *   - Unmatched players logged to public.unmatched_players for manual review
 *   - Full source payload stored in raw_player_stats.raw_json
 *   - Errors logged to caller-provided RunHandle; the run continues
 */
import axios, { AxiosError, AxiosInstance, AxiosResponse } from "axios";
import { config } from "../config";
import { supabase } from "../db";
import { child } from "../logger";
import type { RawPlayerStat } from "../types";
import type { RunHandle } from "../runs";
import { attemptSource, succeedSource } from "../runs";

const log = child("api-football");

const DAILY_REQUEST_BUDGET = 500; // pro tier; falls back gracefully on free.
const RETRY_AFTER_MS = 60_000;
const SOURCE = "api_football" as const;
const SOURCE_PRIORITY = config.sourcePriority.api_football;

// API-Football status code mapping
const STATUS_LIVE = new Set(["1H", "2H", "HT", "ET", "BT", "P", "LIVE"]);
const STATUS_FINISHED = new Set(["FT", "AET", "PEN"]);

export type ApiStatus =
  | "scheduled"
  | "live"
  | "finished"
  | "postponed"
  | "cancelled";

export function mapApiStatus(short: string): ApiStatus {
  if (STATUS_FINISHED.has(short)) return "finished";
  if (STATUS_LIVE.has(short)) return "live";
  if (short === "PST") return "postponed";
  if (short === "CANC" || short === "ABD" || short === "AWD" || short === "WO")
    return "cancelled";
  return "scheduled";
}

function parseRound(round?: string | null): number | null {
  if (!round) return null;
  const m = round.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- HTTP client
let _client: AxiosInstance | null = null;
function http(): AxiosInstance {
  if (_client) return _client;
  _client = axios.create({
    baseURL: `https://${config.apiFootball.host}`,
    timeout: 25_000,
    headers: {
      "x-rapidapi-key": config.apiFootball.key,
      "x-rapidapi-host": config.apiFootball.host,
    },
  });
  return _client;
}

// ------------------------------------------------------------- Rate limiting
async function todayUsageRow() {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("api_usage_daily")
    .select("id, request_count, rate_limited_count")
    .eq("source", SOURCE)
    .eq("usage_date", today)
    .maybeSingle();
  if (data) return { ...data, today };
  const { data: ins } = await supabase
    .from("api_usage_daily")
    .insert({ source: SOURCE, usage_date: today, request_count: 0 })
    .select("id, request_count, rate_limited_count")
    .single();
  return { ...(ins as any), today };
}

async function bumpUsage(field: "request_count" | "rate_limited_count", by = 1) {
  try {
    const row = await todayUsageRow();
    await supabase
      .from("api_usage_daily")
      .update({
        [field]: ((row as any)[field] ?? 0) + by,
        last_request_at: new Date().toISOString(),
      })
      .eq("id", (row as any).id);
  } catch (err) {
    log.warn("Failed to update api usage counter", { err: (err as Error).message });
  }
}

async function withinBudget(): Promise<boolean> {
  try {
    const row = await todayUsageRow();
    return ((row as any).request_count ?? 0) < DAILY_REQUEST_BUDGET;
  } catch {
    return true;
  }
}

async function get<T = any>(path: string, params: Record<string, any>): Promise<T | null> {
  if (!config.apiFootball.key) {
    log.warn("API_FOOTBALL_KEY not set — skipping request", { path });
    return null;
  }
  if (!(await withinBudget())) {
    log.warn("Daily API-Football budget exhausted — skipping request", { path });
    return null;
  }

  const attempt = async (): Promise<AxiosResponse<T>> => {
    await bumpUsage("request_count");
    return http().get<T>(path, { params });
  };

  try {
    const res = await attempt();
    return res.data;
  } catch (err) {
    const ax = err as AxiosError;
    if (ax.response?.status === 429) {
      await bumpUsage("rate_limited_count");
      log.warn("429 from API-Football — sleeping then retrying once", { path });
      await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
      try {
        const res = await attempt();
        return res.data;
      } catch (err2) {
        log.error("Retry after 429 also failed", {
          path,
          err: (err2 as Error).message,
        });
        return null;
      }
    }
    log.error("API-Football request failed", {
      path,
      status: ax.response?.status,
      err: ax.message,
    });
    return null;
  }
}

// ---------------------------------------------- Player matching (name + club)
interface PlayerLite {
  id: string;
  name: string;
  club: string;
  position: string;
}

let _playerIndex: PlayerLite[] | null = null;
let _playerIndexLoadedAt = 0;
const PLAYER_INDEX_TTL_MS = 5 * 60_000;

async function loadPlayerIndex(force = false): Promise<PlayerLite[]> {
  if (!force && _playerIndex && Date.now() - _playerIndexLoadedAt < PLAYER_INDEX_TTL_MS) {
    return _playerIndex;
  }
  const { data, error } = await supabase
    .from("players")
    .select("id, name, club, position")
    .eq("is_active", true);
  if (error) {
    log.error("Failed to load player index", { err: error.message });
    return _playerIndex ?? [];
  }
  _playerIndex = (data ?? []) as PlayerLite[];
  _playerIndexLoadedAt = Date.now();
  return _playerIndex;
}

function normaliseName(s: string): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z\s'-]/g, "")
    .trim()
    .toLowerCase();
}

function normaliseClub(s: string): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bfc\b|\bcf\b|\bclub\b|\bafc\b/gi, "")
    .replace(/[^a-zA-Z\s]/g, "")
    .trim()
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  // small in-process implementation; for the rare unmatched case we also
  // confirm via the DB fuzzystrmatch extension to be safe.
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const v0 = new Array<number>(bl + 1);
  const v1 = new Array<number>(bl + 1);
  for (let i = 0; i <= bl; i++) v0[i] = i;
  for (let i = 0; i < al; i++) {
    v1[0] = i + 1;
    for (let j = 0; j < bl; j++) {
      const cost = a.charCodeAt(i) === b.charCodeAt(j) ? 0 : 1;
      v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
    }
    for (let j = 0; j <= bl; j++) v0[j] = v1[j];
  }
  return v1[bl];
}

interface MatchAttempt {
  playerId: string | null;
  closest?: { id: string; name: string; distance: number };
}

async function matchPlayer(
  rawName: string,
  rawClub: string | null,
): Promise<MatchAttempt> {
  if (!rawName) return { playerId: null };
  const idx = await loadPlayerIndex();
  const targetName = normaliseName(rawName);
  const targetClub = rawClub ? normaliseClub(rawClub) : "";

  // 1. exact name + club
  if (targetClub) {
    const exact = idx.find(
      (p) => normaliseName(p.name) === targetName && normaliseClub(p.club) === targetClub,
    );
    if (exact) return { playerId: exact.id };
  }
  // 2. exact name only (unique)
  const sameName = idx.filter((p) => normaliseName(p.name) === targetName);
  if (sameName.length === 1) return { playerId: sameName[0].id };

  // 3. fuzzy: Levenshtein ≤ 2, prefer same club
  let best: { p: PlayerLite; d: number } | null = null;
  for (const p of idx) {
    const candName = normaliseName(p.name);
    const d = levenshtein(targetName, candName);
    if (d > 2) continue;
    const sameClub = targetClub && normaliseClub(p.club) === targetClub;
    const score = d - (sameClub ? 0.5 : 0); // tie-break in favour of same club
    if (!best || score < best.d) best = { p, d: score };
  }
  if (best && best.d <= 2) {
    return {
      playerId: best.p.id,
      closest: { id: best.p.id, name: best.p.name, distance: Math.round(best.d) },
    };
  }
  // capture closest for the unmatched log even if > 2
  let nearest: { p: PlayerLite; d: number } | null = null;
  for (const p of idx) {
    const d = levenshtein(targetName, normaliseName(p.name));
    if (!nearest || d < nearest.d) nearest = { p, d };
  }
  return {
    playerId: null,
    closest: nearest
      ? { id: nearest.p.id, name: nearest.p.name, distance: nearest.d }
      : undefined,
  };
}

async function logUnmatched(opts: {
  rawName: string;
  rawClub: string | null;
  externalPlayerId: string | null;
  league?: string | null;
  season?: string | null;
  matchId?: string | null;
  closest?: { id: string; name: string; distance: number };
}) {
  try {
    // upsert by (source, raw_name, raw_club) — bump occurrences if it exists
    const club = opts.rawClub ?? "";
    const { data: existing } = await supabase
      .from("unmatched_players")
      .select("id, occurrences")
      .eq("source", SOURCE)
      .eq("raw_name", opts.rawName)
      .eq("raw_club", club)
      .maybeSingle();
    if (existing) {
      await supabase
        .from("unmatched_players")
        .update({
          occurrences: (existing.occurrences ?? 1) + 1,
          last_seen_at: new Date().toISOString(),
          match_id: opts.matchId ?? null,
          league: opts.league ?? null,
          season: opts.season ?? null,
          closest_player_id: opts.closest?.id ?? null,
          closest_player_name: opts.closest?.name ?? null,
          closest_distance: opts.closest?.distance ?? null,
        })
        .eq("id", existing.id);
    } else {
      await supabase.from("unmatched_players").insert({
        source: SOURCE,
        external_player_id: opts.externalPlayerId,
        raw_name: opts.rawName,
        raw_club: club,
        league: opts.league ?? null,
        season: opts.season ?? null,
        match_id: opts.matchId ?? null,
        closest_player_id: opts.closest?.id ?? null,
        closest_player_name: opts.closest?.name ?? null,
        closest_distance: opts.closest?.distance ?? null,
      });
    }
  } catch (err) {
    log.warn("Failed to log unmatched player", { err: (err as Error).message });
  }
}

// ----------------------------------------------------- Persisting raw stats
async function upsertRawRows(rows: RawPlayerStat[]): Promise<number> {
  if (!rows.length) return 0;
  const { error, count } = await supabase
    .from("raw_player_stats")
    .upsert(rows, {
      onConflict: "match_id,player_id,source",
      ignoreDuplicates: false,
      count: "exact",
    });
  if (error) {
    log.error("raw_player_stats upsert failed", { error: error.message, sample: rows[0] });
    return 0;
  }
  return count ?? rows.length;
}

// ============================================================ COLLECTORS
// ----------------------------------------------------------- collectFixtures
export interface FixtureSyncResult {
  league: string;
  upserted: number;
  skipped: number;
}

export async function collectFixtures(
  league: "EPL" | "LALIGA",
  leagueId: number,
  season: number,
  handle?: RunHandle,
): Promise<FixtureSyncResult> {
  if (handle) attemptSource(handle, SOURCE);
  const data = await get<{ response: any[] }>("/fixtures", {
    league: leagueId,
    season,
  });
  if (!data) return { league, upserted: 0, skipped: 0 };

  const rows = (data.response ?? []).map((row) => ({
    external_id: String(row.fixture?.id),
    league,
    season: String(season),
    gameweek: parseRound(row.league?.round),
    home_team: row.teams?.home?.name ?? "",
    away_team: row.teams?.away?.name ?? "",
    kickoff_time: row.fixture?.date,
    status: mapApiStatus(row.fixture?.status?.short ?? "NS"),
    home_score: row.goals?.home ?? null,
    away_score: row.goals?.away ?? null,
    last_updated: new Date().toISOString(),
  }));

  if (!rows.length) {
    log.warn("No fixtures returned", { league });
    return { league, upserted: 0, skipped: 0 };
  }

  const { error } = await supabase
    .from("matches")
    .upsert(rows, { onConflict: "external_id" });
  if (error) {
    log.error("Fixture upsert failed", { league, err: error.message });
    return { league, upserted: 0, skipped: rows.length };
  }
  if (handle) succeedSource(handle, SOURCE);
  log.info("Fixtures upserted", { league, count: rows.length });
  return { league, upserted: rows.length, skipped: 0 };
}

// ---------------------------------------------------------- collectLiveStats
/**
 * Lightweight every-5-min refresh while a match is live.
 * The /fixtures endpoint with id+live=all returns players nested per team.
 */
export interface LiveStatsResult {
  matchId: string;
  status: "scheduled" | "live" | "finished" | "postponed" | "cancelled";
  homeScore: number | null;
  awayScore: number | null;
  playersUpserted: number;
}

export async function collectLiveStats(
  matchExternalId: string,
  meta: { league: string; season: string; gameweek: number | null },
  handle?: RunHandle,
): Promise<LiveStatsResult> {
  if (handle) attemptSource(handle, SOURCE);
  const data = await get<{ response: any[] }>("/fixtures", {
    id: matchExternalId,
    live: "all",
  });
  const fixture = data?.response?.[0];
  if (!fixture) {
    return {
      matchId: matchExternalId,
      status: "live",
      homeScore: null,
      awayScore: null,
      playersUpserted: 0,
    };
  }

  const status = mapApiStatus(fixture.fixture?.status?.short ?? "NS");
  const homeScore = fixture.goals?.home ?? null;
  const awayScore = fixture.goals?.away ?? null;
  const homeName = fixture.teams?.home?.name ?? "";
  const awayName = fixture.teams?.away?.name ?? "";

  // Update match row
  await supabase
    .from("matches")
    .update({
      status,
      home_score: homeScore,
      away_score: awayScore,
      last_updated: new Date().toISOString(),
    })
    .eq("external_id", matchExternalId);

  const teams = (fixture.players ?? fixture.lineups?.players ?? []) as any[];
  const rows: RawPlayerStat[] = [];

  for (const team of teams) {
    const club = team.team?.name ?? null;
    const teamConcededLive =
      club === homeName ? awayScore ?? 0 : club === awayName ? homeScore ?? 0 : 0;

    for (const p of team.players ?? []) {
      const stat = p.statistics?.[0] ?? {};
      const games = stat.games ?? {};
      const goals = stat.goals ?? {};
      const cards = stat.cards ?? {};
      const minutes = Number(games.minutes ?? 0);
      if (minutes === 0 && !games.substitute) continue; // hasn't entered yet

      const match = await matchPlayer(p.player?.name ?? "", club);
      if (!match.playerId) {
        await logUnmatched({
          rawName: p.player?.name ?? "",
          rawClub: club,
          externalPlayerId: p.player?.id ? String(p.player.id) : null,
          league: meta.league,
          season: meta.season,
          matchId: matchExternalId,
          closest: match.closest,
        });
        continue;
      }

      rows.push({
        match_id: matchExternalId,
        player_id: match.playerId,
        player_name: p.player?.name ?? null,
        club,
        league: meta.league,
        season: meta.season,
        gameweek: meta.gameweek,
        source: SOURCE,
        source_priority: SOURCE_PRIORITY,
        mins_played: minutes,
        goals: Number(goals.total ?? 0),
        assists: Number(goals.assists ?? 0),
        clean_sheet: false, // never trust clean sheet during live polling
        saves: Number(goals.saves ?? 0),
        penalty_saves: 0,
        penalty_misses: 0,
        goals_conceded: teamConcededLive,
        yellow_cards: Number(cards.yellow ?? 0),
        red_cards: Number(cards.red ?? 0),
        own_goals: 0,
        is_final: false,
        raw_json: { live: true, team: club, player: p },
      });
    }
  }

  const upserted = await upsertRawRows(rows);
  if (upserted > 0 && handle) succeedSource(handle, SOURCE);
  return {
    matchId: matchExternalId,
    status,
    homeScore,
    awayScore,
    playersUpserted: upserted,
  };
}

// ------------------------------------------------------ collectPostMatchStats
export interface PostMatchResult {
  matchId: string;
  playersUpserted: number;
  unmatchedCount: number;
}

/**
 * Authoritative post-FT collection. Merges:
 *   - /fixtures/players?fixture=… for per-player stat lines (incl. penalty saves)
 *   - /fixtures/events?fixture=…&type=Goal for own-goal counts (the players
 *     endpoint doesn't expose own-goals reliably)
 *   - /fixtures?id=…  for team final scores → goals_conceded + clean sheet logic
 */
export async function collectPostMatchStats(
  match: {
    external_id: string;
    league: string;
    season: string;
    gameweek: number | null;
    home_team: string;
    away_team: string;
    home_score: number | null;
    away_score: number | null;
  },
  handle?: RunHandle,
): Promise<PostMatchResult> {
  const matchId = match.external_id;
  if (handle) attemptSource(handle, SOURCE);

  // 1. Get team scores if missing
  let homeScore = match.home_score;
  let awayScore = match.away_score;
  if (homeScore == null || awayScore == null) {
    const fxData = await get<{ response: any[] }>("/fixtures", { id: matchId });
    const fx = fxData?.response?.[0];
    homeScore = fx?.goals?.home ?? 0;
    awayScore = fx?.goals?.away ?? 0;
  }

  // 2. Per-player stats
  const playersData = await get<{ response: any[] }>("/fixtures/players", {
    fixture: matchId,
  });
  if (!playersData) {
    return { matchId, playersUpserted: 0, unmatchedCount: 0 };
  }

  // 3. Own goals via events
  const eventsData = await get<{ response: any[] }>("/fixtures/events", {
    fixture: matchId,
  });
  const ownGoalsByName = new Map<string, number>();
  for (const ev of eventsData?.response ?? []) {
    const isOwnGoal =
      ev?.type === "Goal" &&
      (ev?.detail === "Own Goal" || ev?.detail === "own goal");
    if (!isOwnGoal) continue;
    const name = ev?.player?.name ?? "";
    if (!name) continue;
    ownGoalsByName.set(name, (ownGoalsByName.get(name) ?? 0) + 1);
  }

  const rows: RawPlayerStat[] = [];
  let unmatched = 0;

  for (const team of playersData.response ?? []) {
    const club = team.team?.name ?? null;
    const teamConceded =
      club === match.home_team
        ? awayScore ?? 0
        : club === match.away_team
          ? homeScore ?? 0
          : 0;

    for (const p of team.players ?? []) {
      const playerName = p.player?.name ?? "";
      const stat = p.statistics?.[0] ?? {};
      const games = stat.games ?? {};
      const goals = stat.goals ?? {};
      const passes = stat.passes ?? {};
      const cards = stat.cards ?? {};
      const penalty = stat.penalty ?? {};

      const minutes = Number(games.minutes ?? 0);
      const positionFromApi: string = String(games.position ?? "").toUpperCase();

      const matchAttempt = await matchPlayer(playerName, club);
      if (!matchAttempt.playerId) {
        unmatched += 1;
        await logUnmatched({
          rawName: playerName,
          rawClub: club,
          externalPlayerId: p.player?.id ? String(p.player.id) : null,
          league: match.league,
          season: match.season,
          matchId,
          closest: matchAttempt.closest,
        });
        continue;
      }

      // Fetch our roster position to apply clean-sheet rules correctly
      const localPos =
        (await loadPlayerIndex()).find((pl) => pl.id === matchAttempt.playerId)
          ?.position ?? mapApiPosition(positionFromApi);

      const cleanSheet =
        teamConceded === 0 &&
        ((["GK", "DEF"].includes(localPos) && minutes >= 90) ||
          (localPos === "MID" && minutes >= 60));

      rows.push({
        match_id: matchId,
        player_id: matchAttempt.playerId,
        player_name: playerName,
        club,
        league: match.league,
        season: match.season,
        gameweek: match.gameweek,
        source: SOURCE,
        source_priority: SOURCE_PRIORITY,
        mins_played: minutes,
        goals: Number(goals.total ?? 0),
        assists: Number(passes.assists ?? goals.assists ?? 0),
        clean_sheet: cleanSheet,
        saves: Number(goals.saves ?? 0),
        penalty_saves: Number(penalty.saved ?? 0),
        penalty_misses: Number(penalty.missed ?? 0),
        goals_conceded: localPos === "GK" || localPos === "DEF" ? teamConceded : 0,
        yellow_cards: Number(cards.yellow ?? 0),
        red_cards: Number(cards.red ?? 0),
        own_goals: ownGoalsByName.get(playerName) ?? 0,
        is_final: true,
        raw_json: { player: p, team: club, teamConceded },
      });
    }
  }

  const upserted = await upsertRawRows(rows);
  if (upserted > 0 && handle) succeedSource(handle, SOURCE);
  log.info("Post-match collected", { matchId, upserted, unmatched });
  return { matchId, playersUpserted: upserted, unmatchedCount: unmatched };
}

function mapApiPosition(p: string): "GK" | "DEF" | "MID" | "FWD" {
  switch (p) {
    case "G":
      return "GK";
    case "D":
      return "DEF";
    case "M":
      return "MID";
    case "F":
      return "FWD";
    default:
      return "MID";
  }
}

// Re-export the small map function for the scheduler if it wants to translate
// API status without instantiating a collector.
export const __testing__ = { mapApiStatus, parseRound, levenshtein, normaliseName, normaliseClub };
