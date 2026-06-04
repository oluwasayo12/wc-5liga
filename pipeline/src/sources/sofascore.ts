import axios from "axios";
import { config } from "../config";
import { child } from "../logger";
import type { RawPlayerStat } from "../types";

const log = child("sofascore");

/**
 * Sofascore exposes a JSON API at api.sofascore.com. It's lightly
 * undocumented and rate-limited — keep request volume low and respect
 * Retry-After. We use plain axios (no Playwright) when an event ID is
 * known.
 */
export class SofascoreClient {
  enabled = config.scraper.enableSofascore;

  async fetch(
    matchId: string,
    sofascoreEventId: string,
    meta: {
      league: string;
      season: string;
      gameweek: number | null;
      isFinal: boolean;
    },
  ): Promise<RawPlayerStat[]> {
    if (!this.enabled) return [];
    try {
      const url = `https://api.sofascore.com/api/v1/event/${sofascoreEventId}/lineups`;
      const { data } = await axios.get(url, {
        timeout: 20_000,
        headers: { "User-Agent": config.scraper.userAgent },
      });
      const teams = ["home", "away"] as const;
      const out: RawPlayerStat[] = [];
      for (const side of teams) {
        const team = data?.[side];
        const club = team?.team?.name ?? null;
        const players = (team?.players ?? []) as any[];
        for (const p of players) {
          const stats = p.statistics ?? {};
          const minutes = Number(stats.minutesPlayed ?? 0);
          const conceded = Number(stats.goalsConceded ?? 0);
          out.push({
            match_id: matchId,
            player_id: null,
            player_name: p.player?.name ?? null,
            club,
            league: meta.league,
            season: meta.season,
            gameweek: meta.gameweek,
            source: "sofascore",
            source_priority: config.sourcePriority.sofascore,
            mins_played: minutes,
            goals: Number(stats.goals ?? 0),
            assists: Number(stats.goalAssist ?? 0),
            clean_sheet: minutes >= 60 && conceded === 0,
            saves: Number(stats.saves ?? 0),
            penalty_saves: Number(stats.penaltySave ?? 0),
            penalty_misses: Number(stats.penaltyMiss ?? 0),
            goals_conceded: conceded,
            yellow_cards: Number(stats.yellowCard ?? 0),
            red_cards: Number(stats.redCard ?? 0),
            own_goals: Number(stats.ownGoals ?? 0),
            is_final: meta.isFinal,
            raw_json: p,
          });
        }
      }
      return out;
    } catch (err) {
      log.warn("Sofascore fetch failed", { matchId, err: (err as Error).message });
      return [];
    }
  }
}
