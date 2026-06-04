import { config } from "../config";
import { child } from "../logger";
import { withPage } from "./playwrightBase";
import type { RawPlayerStat } from "../types";

const log = child("fbref");

/**
 * FBref doesn't expose API-Football fixture IDs, so callers pass the FBref
 * match URL (or a slug) when they have one. If you only have teams + date,
 * implement a search step before calling parseFixture.
 *
 * Selectors here are intentionally conservative — adapt to FBref's current
 * DOM. Tables with id="stats_<team_id>_summary" hold player rows.
 */
export class FBrefScraper {
  enabled = config.scraper.enableFbref;

  async fetch(
    matchId: string,
    fbrefUrl: string,
    meta: {
      league: string;
      season: string;
      gameweek: number | null;
      isFinal: boolean;
    },
  ): Promise<RawPlayerStat[]> {
    if (!this.enabled) return [];
    return withPage(async (page) => {
      log.debug("Loading FBref match", { fbrefUrl });
      await page.goto(fbrefUrl, { waitUntil: "domcontentloaded" });

      const rows = await page.$$eval(
        "table[id^='stats_'][id$='_summary'] tbody tr",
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
              pens_made: cell("pens_made"),
              pens_att: cell("pens_att"),
              gk_saves: cell("gk_saves"),
              gk_goals_against: cell("gk_goals_against"),
              gk_clean_sheet: cell("gk_clean_sheets"),
              club:
                tr
                  .closest("table")
                  ?.getAttribute("id")
                  ?.replace("stats_", "")
                  .replace("_summary", "") ?? "",
            };
          }),
      );

      return rows
        .filter((r) => r.player)
        .map((r) => {
          const minutes = toInt(r.minutes);
          const conceded = toInt(r.gk_goals_against);
          const pensAtt = toInt(r.pens_att);
          const pensMade = toInt(r.pens_made);
          return {
            match_id: matchId,
            player_id: null,
            player_name: r.player,
            club: r.club,
            league: meta.league,
            season: meta.season,
            gameweek: meta.gameweek,
            source: "fbref" as const,
            source_priority: config.sourcePriority.fbref,
            mins_played: minutes,
            goals: toInt(r.goals),
            assists: toInt(r.assists),
            clean_sheet: minutes >= 60 && conceded === 0,
            saves: toInt(r.gk_saves),
            penalty_saves: 0, // FBref tracks pens against / saved separately on GK pages
            penalty_misses: Math.max(pensAtt - pensMade, 0),
            goals_conceded: conceded,
            yellow_cards: toInt(r.yellows),
            red_cards: toInt(r.reds),
            own_goals: toInt(r.own_goals),
            is_final: meta.isFinal,
            raw_json: r,
          };
        });
    });
  }
}

function toInt(s: string): number {
  const n = parseInt((s ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}
