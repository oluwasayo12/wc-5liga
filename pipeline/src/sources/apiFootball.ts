import axios, { AxiosInstance } from "axios";
import { config } from "../config";
import { child } from "../logger";
import type { LeagueCode, RawPlayerStat } from "../types";

const log = child("api-football");

export interface AFFixture {
  fixture_id: string;
  league_code: LeagueCode;
  league_id: number;
  season: number;
  gameweek: number | null;
  kickoff_iso: string;
  home_team: string;
  away_team: string;
  status_short: string; // 'NS','1H','HT','2H','FT','AET','PEN','PST','CANC'...
  home_score: number | null;
  away_score: number | null;
}

const LIVE_STATUSES = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE"]);
const FINISHED_STATUSES = new Set(["FT", "AET", "PEN"]);

export class ApiFootballClient {
  private http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: `https://${config.apiFootball.host}`,
      timeout: 20_000,
      headers: {
        "x-rapidapi-key": config.apiFootball.key,
        "x-rapidapi-host": config.apiFootball.host,
      },
    });
  }

  isFinished(status: string) {
    return FINISHED_STATUSES.has(status);
  }
  isLive(status: string) {
    return LIVE_STATUSES.has(status);
  }

  async getFixturesForLeague(
    league: LeagueCode,
    leagueId: number,
    season: number,
  ): Promise<AFFixture[]> {
    if (!config.apiFootball.key) {
      log.warn("API_FOOTBALL_KEY not set — returning empty fixture list", { league });
      return [];
    }
    const { data } = await this.http.get("/fixtures", {
      params: { league: leagueId, season },
    });
    const arr: any[] = data?.response ?? [];
    return arr.map((row) => ({
      fixture_id: String(row.fixture.id),
      league_code: league,
      league_id: leagueId,
      season,
      gameweek: parseRound(row.league?.round),
      kickoff_iso: row.fixture.date,
      home_team: row.teams?.home?.name ?? "",
      away_team: row.teams?.away?.name ?? "",
      status_short: row.fixture?.status?.short ?? "NS",
      home_score: row.goals?.home ?? null,
      away_score: row.goals?.away ?? null,
    }));
  }

  async getFixtureById(fixtureId: string): Promise<AFFixture | null> {
    if (!config.apiFootball.key) return null;
    const { data } = await this.http.get("/fixtures", { params: { id: fixtureId } });
    const row = data?.response?.[0];
    if (!row) return null;
    const leagueId = row.league?.id;
    const code: LeagueCode =
      leagueId === config.apiFootball.eplId ? "EPL" : "LALIGA";
    return {
      fixture_id: String(row.fixture.id),
      league_code: code,
      league_id: leagueId,
      season: row.league?.season,
      gameweek: parseRound(row.league?.round),
      kickoff_iso: row.fixture.date,
      home_team: row.teams?.home?.name ?? "",
      away_team: row.teams?.away?.name ?? "",
      status_short: row.fixture?.status?.short ?? "NS",
      home_score: row.goals?.home ?? null,
      away_score: row.goals?.away ?? null,
    };
  }

  /** Per-player stats for one fixture. */
  async getPlayerStatsForFixture(
    fixtureId: string,
    meta: { league: string; season: string; gameweek: number | null; isFinal: boolean },
  ): Promise<RawPlayerStat[]> {
    if (!config.apiFootball.key) return [];
    const { data } = await this.http.get("/fixtures/players", {
      params: { fixture: fixtureId },
    });
    const teams: any[] = data?.response ?? [];
    const out: RawPlayerStat[] = [];
    for (const team of teams) {
      const club = team.team?.name ?? null;
      for (const p of team.players ?? []) {
        const s = p.statistics?.[0] ?? {};
        const games = s.games ?? {};
        const goals = s.goals ?? {};
        const passes = s.passes ?? {};
        const cards = s.cards ?? {};
        const penalty = s.penalty ?? {};
        const minutes = Number(games.minutes ?? 0);
        const goalsConceded = Number(goals.conceded ?? 0);
        out.push({
          match_id: String(fixtureId),
          player_id: null,
          player_name: p.player?.name ?? null,
          club,
          league: meta.league,
          season: meta.season,
          gameweek: meta.gameweek,
          source: "api_football",
          source_priority: config.sourcePriority.api_football,
          mins_played: minutes,
          goals: Number(goals.total ?? 0),
          assists: Number(passes.assists ?? goals.assists ?? 0),
          clean_sheet: minutes >= 60 && goalsConceded === 0,
          saves: Number(goals.saves ?? 0),
          penalty_saves: Number(penalty.saved ?? 0),
          penalty_misses: Number(penalty.missed ?? 0),
          goals_conceded: goalsConceded,
          yellow_cards: Number(cards.yellow ?? 0),
          red_cards: Number(cards.red ?? 0),
          own_goals: Number(goals.own ?? 0),
          is_final: meta.isFinal,
          raw_json: p,
        });
      }
    }
    return out;
  }
}

function parseRound(round?: string): number | null {
  if (!round) return null;
  // e.g. "Regular Season - 32"
  const m = round.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
}
