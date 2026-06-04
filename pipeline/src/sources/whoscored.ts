import { config } from "../config";
import { child } from "../logger";
import { withPage } from "./playwrightBase";
import type { RawPlayerStat } from "../types";

const log = child("whoscored");

/**
 * WhoScored aggressively blocks scraping (Cloudflare + JS challenges).
 * This implementation is best-effort and runs last in the priority chain.
 * Prefer api_football and FBref where possible.
 */
export class WhoScoredScraper {
  enabled = config.scraper.enableWhoscored;

  async fetch(
    matchId: string,
    whoscoredUrl: string,
    meta: {
      league: string;
      season: string;
      gameweek: number | null;
      isFinal: boolean;
    },
  ): Promise<RawPlayerStat[]> {
    if (!this.enabled) return [];
    try {
      return await withPage(async (page) => {
        await page.goto(whoscoredUrl, { waitUntil: "domcontentloaded" });
        // Wait for the player ratings block; tune selector as needed.
        await page
          .waitForSelector("#live-player-home-stats, #live-player-away-stats", { timeout: 15_000 })
          .catch(() => undefined);

        const rows = await page.$$eval(
          "#live-player-home-stats tr, #live-player-away-stats tr",
          (trs) =>
            trs
              .map((tr) => {
                const cells = Array.from(tr.querySelectorAll("td")).map((c) =>
                  (c.textContent ?? "").trim(),
                );
                const name =
                  tr.querySelector(".player-link, a.player-link")?.textContent?.trim() ?? "";
                return { name, cells };
              })
              .filter((r) => r.name),
        );

        return rows.map((r) => {
          // WhoScored column order varies by view; expose the raw row in raw_json
          // and only fill what we can confidently parse.
          const minutes = parseInt(r.cells.find((c) => /^\d{1,3}$/.test(c)) ?? "0", 10) || 0;
          return {
            match_id: matchId,
            player_id: null,
            player_name: r.name,
            club: null,
            league: meta.league,
            season: meta.season,
            gameweek: meta.gameweek,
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
            is_final: meta.isFinal,
            raw_json: r,
          };
        });
      });
    } catch (err) {
      log.warn("WhoScored fetch failed", { matchId, err: (err as Error).message });
      return [];
    }
  }
}
