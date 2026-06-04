/**
 * Opta F22 XML parser — the production data feed for 5Liga.
 *
 * The Opta SportsData "F22" Player Stats feed ships four XML file types per
 * day. Each file follows roughly this shape (simplified):
 *
 *   <Fantasy>
 *     <Match uID="g123" gameweek="32" league="EPL" season="2025"
 *            kick_off="2025-04-19T14:00:00Z" home_team="Arsenal"
 *            away_team="Chelsea" home_score="2" away_score="1">
 *       <Team uID="t1" name="Arsenal">
 *         <Player uID="p17" first_name="Bukayo" last_name="Saka">
 *           <Stat type="mins_played">90</Stat>
 *           <Stat type="goals">1</Stat>
 *           <Stat type="goal_assists">0</Stat>
 *           <Stat type="clean_sheet">false</Stat>
 *           <Stat type="saves">0</Stat>
 *           <Stat type="penalty_save">0</Stat>
 *           <Stat type="pens_missed">0</Stat>
 *           <Stat type="goals_conceded">1</Stat>
 *           <Stat type="yellow_card">0</Stat>
 *           <Stat type="red_card">0</Stat>
 *           <Stat type="own_goals">0</Stat>
 *         </Player>
 *       </Team>
 *     </Match>
 *   </Fantasy>
 *
 * The parser is permissive: stat names may be lower- or upper-case, and the
 * <Stat> value may be in the text body (`#text`) or a `value` attribute.
 *
 * Output rows are upserted into raw_player_stats with:
 *   source = 'opta_f22'
 *   source_priority = 0      (highest — overrides every other source)
 *   is_final = true
 */

import { promises as fs } from "fs";
import path from "path";
import { XMLParser } from "fast-xml-parser";
import { supabase } from "../db";
import { child } from "../logger";
import type { RawPlayerStat } from "../types";
import { upsertRawStats } from "../storage/rawStats";

const log = child("opta-f22");

/** The file flavours we expect to receive in the daily drop. */
export type OptaFeedKind =
  | "daily_match"
  | "cumulative"
  | "squads"
  | "schedule";

export interface OptaParseResult {
  kind: OptaFeedKind;
  matchesProcessed: number;
  rowsUpserted: number;
  warnings: string[];
}

interface OptaPlayer {
  external_id: string;
  full_name: string;
  team_name: string;
  stats: RawStatMap;
}

interface OptaMatch {
  external_id: string;
  league: string | null;
  season: string | null;
  gameweek: number | null;
  home_team: string;
  away_team: string;
  kickoff_time: string | null;
  home_score: number | null;
  away_score: number | null;
  players: OptaPlayer[];
}

type RawStatMap = {
  mins_played: number;
  goals: number;
  assists: number;
  clean_sheet: boolean;
  saves: number;
  penalty_saves: number;
  penalty_misses: number;
  goals_conceded: number;
  yellow_cards: number;
  red_cards: number;
  own_goals: number;
};

const EMPTY_STATS: RawStatMap = {
  mins_played: 0,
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
};

/**
 * Map every Opta stat name we care about to our internal key. Keys are
 * lower-cased for matching. Multiple aliases collapse to one internal field.
 */
const STAT_NAME_MAP: Record<string, keyof RawStatMap> = {
  mins_played: "mins_played",
  minutes_played: "mins_played",
  minutes: "mins_played",
  goals: "goals",
  goal: "goals",
  goal_assists: "assists",
  assists: "assists",
  assist: "assists",
  clean_sheet: "clean_sheet",
  cleansheet: "clean_sheet",
  saves: "saves",
  penalty_save: "penalty_saves",
  penalty_saves: "penalty_saves",
  pen_saves: "penalty_saves",
  pens_missed: "penalty_misses",
  penalty_miss: "penalty_misses",
  penalty_misses: "penalty_misses",
  goals_conceded: "goals_conceded",
  yellow_card: "yellow_cards",
  yellow_cards: "yellow_cards",
  red_card: "red_cards",
  red_cards: "red_cards",
  own_goals: "own_goals",
  own_goal: "own_goals",
};

/* ------------------------------------------------------------------ */
/*                      XML → typed object helpers                     */
/* ------------------------------------------------------------------ */

function asArray<T>(maybe: T | T[] | undefined | null): T[] {
  if (maybe === undefined || maybe === null) return [];
  return Array.isArray(maybe) ? maybe : [maybe];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.filter(isRecord);
  return isRecord(value) ? [value] : [];
}

function readAttr(node: Record<string, unknown>, name: string): string | null {
  const v = node[`@_${name}`];
  if (v === undefined || v === null || v === "") return null;
  return String(v);
}

function readStatValue(stat: Record<string, unknown>): string {
  const text = stat["#text"];
  if (text !== undefined && text !== null) return String(text);
  const attr = stat["@_value"];
  if (attr !== undefined && attr !== null) return String(attr);
  return "";
}

function parseBool(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes" || v === "y";
}

function parseIntSafe(raw: string): number {
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : 0;
}

function applyStat(
  bag: RawStatMap,
  rawType: string,
  rawValue: string,
): boolean {
  const key = STAT_NAME_MAP[rawType.trim().toLowerCase()];
  if (!key) return false;
  if (key === "clean_sheet") {
    bag[key] = parseBool(rawValue);
  } else {
    (bag[key] as number) = parseIntSafe(rawValue);
  }
  return true;
}

function buildPlayer(
  playerNode: Record<string, unknown>,
  teamName: string,
  warnings: string[],
): OptaPlayer | null {
  const external_id = readAttr(playerNode, "uID") ?? readAttr(playerNode, "id");
  if (!external_id) {
    warnings.push("player missing uID — skipped");
    return null;
  }
  const first = readAttr(playerNode, "first_name") ?? "";
  const last = readAttr(playerNode, "last_name") ?? "";
  const full = readAttr(playerNode, "name") ?? `${first} ${last}`.trim();

  const stats: RawStatMap = { ...EMPTY_STATS };
  const statNodes = asRecordArray(playerNode["Stat"]);
  for (const s of statNodes) {
    const type = readAttr(s, "type") ?? "";
    const value = readStatValue(s);
    if (!type) continue;
    if (!applyStat(stats, type, value)) {
      // Unknown stat type — silently ignore (Opta ships ~60 stats per player)
    }
  }

  return {
    external_id,
    full_name: full || external_id,
    team_name: teamName,
    stats,
  };
}

function buildMatch(
  matchNode: Record<string, unknown>,
  warnings: string[],
): OptaMatch | null {
  const external_id =
    readAttr(matchNode, "uID") ?? readAttr(matchNode, "id");
  if (!external_id) {
    warnings.push("match missing uID — skipped");
    return null;
  }
  const teams = asRecordArray(matchNode["Team"]);
  if (teams.length === 0) return null;

  const home_team =
    readAttr(matchNode, "home_team") ??
    (teams[0] ? readAttr(teams[0], "name") : null) ??
    "Unknown";
  const away_team =
    readAttr(matchNode, "away_team") ??
    (teams[1] ? readAttr(teams[1], "name") : null) ??
    "Unknown";

  const players: OptaPlayer[] = [];
  for (const team of teams) {
    const teamName = readAttr(team, "name") ?? "Unknown";
    const ps = asRecordArray(team["Player"]);
    for (const p of ps) {
      const built = buildPlayer(p, teamName, warnings);
      if (built) players.push(built);
    }
  }

  const gwAttr = readAttr(matchNode, "gameweek") ?? readAttr(matchNode, "round");
  const homeScoreAttr = readAttr(matchNode, "home_score");
  const awayScoreAttr = readAttr(matchNode, "away_score");

  return {
    external_id,
    league: readAttr(matchNode, "league"),
    season: readAttr(matchNode, "season"),
    gameweek: gwAttr ? parseIntSafe(gwAttr) : null,
    home_team,
    away_team,
    kickoff_time:
      readAttr(matchNode, "kick_off") ?? readAttr(matchNode, "kickoff"),
    home_score: homeScoreAttr ? parseIntSafe(homeScoreAttr) : null,
    away_score: awayScoreAttr ? parseIntSafe(awayScoreAttr) : null,
    players,
  };
}

/* ------------------------------------------------------------------ */
/*                            Public API                              */
/* ------------------------------------------------------------------ */

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
});

/** Heuristic: tell which feed flavour a file is from its filename. */
export function detectFeedKind(filename: string): OptaFeedKind {
  const lower = path.basename(filename).toLowerCase();
  if (lower.includes("squad")) return "squads";
  if (lower.includes("schedule") || lower.includes("fixtures"))
    return "schedule";
  if (lower.includes("cumulative") || lower.includes("season"))
    return "cumulative";
  return "daily_match";
}

/**
 * Convert a parsed match → array of RawPlayerStat rows ready for upsert.
 * Adds source='opta_f22', source_priority=0, is_final=true to every row.
 */
export function matchToRawStats(match: OptaMatch): RawPlayerStat[] {
  return match.players.map((p) => ({
    match_id: match.external_id,
    player_id: null,
    player_name: p.full_name,
    club: p.team_name,
    league: match.league ?? null,
    season: match.season ?? null,
    gameweek: match.gameweek ?? null,
    source: "opta_f22" as unknown as RawPlayerStat["source"],
    source_priority: 0,
    mins_played: p.stats.mins_played,
    goals: p.stats.goals,
    assists: p.stats.assists,
    clean_sheet: p.stats.clean_sheet,
    saves: p.stats.saves,
    penalty_saves: p.stats.penalty_saves,
    penalty_misses: p.stats.penalty_misses,
    goals_conceded: p.stats.goals_conceded,
    yellow_cards: p.stats.yellow_cards,
    red_cards: p.stats.red_cards,
    own_goals: p.stats.own_goals,
    is_final: true,
    raw_json: { external_player_id: p.external_id },
  }));
}

/** Pure parser — returns the matches contained in the XML string. */
export function parseOptaF22Xml(xml: string): {
  matches: OptaMatch[];
  warnings: string[];
} {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = xmlParser.parse(xml) as unknown;
  } catch (err) {
    warnings.push(`xml parse failed: ${(err as Error).message}`);
    return { matches: [], warnings };
  }
  const parsedRecord = isRecord(parsed) ? parsed : {};
  const rootCandidate =
    parsedRecord["Fantasy"] ?? parsedRecord["fantasy"] ?? parsedRecord;
  const root = isRecord(rootCandidate) ? rootCandidate : {};
  const matchNodes = asRecordArray(root["Match"] ?? root["match"]);
  const matches: OptaMatch[] = [];
  for (const mn of matchNodes) {
    const m = buildMatch(mn, warnings);
    if (m) matches.push(m);
  }
  return { matches, warnings };
}

/**
 * Upsert the matches summary into the `matches` table. Schedule + daily
 * feeds both contribute fixture rows; the daily feed also fills in scores
 * and flips status to 'finished'.
 */
async function upsertMatches(matches: OptaMatch[], kind: OptaFeedKind) {
  if (matches.length === 0) return;
  const rows = matches.map((m) => ({
    external_id: m.external_id,
    league: m.league ?? "EPL",
    season: m.season ?? String(new Date().getFullYear()),
    gameweek: m.gameweek,
    home_team: m.home_team,
    away_team: m.away_team,
    kickoff_time: m.kickoff_time ?? new Date().toISOString(),
    home_score: m.home_score,
    away_score: m.away_score,
    status:
      kind === "schedule"
        ? "scheduled"
        : kind === "daily_match" || kind === "cumulative"
          ? "finished"
          : "scheduled",
    last_updated: new Date().toISOString(),
  }));
  const { error } = await supabase
    .from("matches")
    .upsert(rows, { onConflict: "external_id", ignoreDuplicates: false });
  if (error) {
    log.warn("matches upsert failed", { error: error.message });
  }
}

/**
 * Parse a single Opta F22 XML file and persist all results.
 * Safe to re-run on the same file (uses upserts).
 */
export async function parseOptaF22DailyFile(
  xmlFilePath: string,
): Promise<OptaParseResult> {
  const kind = detectFeedKind(xmlFilePath);
  log.info("Parsing Opta F22 file", { file: xmlFilePath, kind });
  let xml: string;
  try {
    xml = await fs.readFile(xmlFilePath, "utf-8");
  } catch (err) {
    throw new Error(
      `Cannot read Opta XML file ${xmlFilePath}: ${(err as Error).message}`,
    );
  }

  const { matches, warnings } = parseOptaF22Xml(xml);
  if (warnings.length) {
    log.warn("Opta parse warnings", { file: xmlFilePath, warnings });
  }

  await upsertMatches(matches, kind);

  // Squads / schedule feeds carry no per-match player stats — skip stats step.
  if (kind === "squads" || kind === "schedule") {
    return {
      kind,
      matchesProcessed: matches.length,
      rowsUpserted: 0,
      warnings,
    };
  }

  let total = 0;
  for (const match of matches) {
    const rows = matchToRawStats(match);
    if (rows.length === 0) continue;
    const inserted = await upsertRawStats(rows);
    total += inserted;
  }

  log.info("Opta F22 file processed", {
    file: xmlFilePath,
    kind,
    matches: matches.length,
    rows: total,
  });

  return {
    kind,
    matchesProcessed: matches.length,
    rowsUpserted: total,
    warnings,
  };
}

/**
 * Parse every XML file in a directory (used by the file-watcher when in
 * OPTA mode).
 */
export async function parseOptaDirectory(
  dirPath: string,
): Promise<OptaParseResult[]> {
  const entries = await fs.readdir(dirPath);
  const xmlFiles = entries.filter((f) => f.toLowerCase().endsWith(".xml"));
  const results: OptaParseResult[] = [];
  for (const f of xmlFiles) {
    try {
      const r = await parseOptaF22DailyFile(path.join(dirPath, f));
      results.push(r);
    } catch (err) {
      log.error("Failed to parse Opta file", {
        file: f,
        error: (err as Error).message,
      });
    }
  }
  return results;
}
