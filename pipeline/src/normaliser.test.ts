/**
 * Unit tests for src/normaliser.ts
 *
 * Locks in the three resolution rule families:
 *   • priority — primary numeric fields prefer the lowest source_priority,
 *     and within a tie prefer is_final
 *   • conservative-min — goals & assists pick the LOWEST value when
 *     sources disagree by more than 1
 *   • strict-max — yellow_cards & red_cards always pick the HIGHEST
 *     value across all sources
 *
 * Plus the supporting clean-sheet "any true wins" rule and the empty-input
 * short-circuit.
 */
import { describe, it, expect } from "vitest";
import { normalisePlayer, normaliseAll } from "./normaliser";
import type { RawPlayerStat, SourceName } from "./types";

const PLAYER = "11111111-1111-1111-1111-111111111111";
const PLAYER_B = "22222222-2222-2222-2222-222222222222";
const MATCH = "match-99";

interface RowOverrides extends Partial<RawPlayerStat> {
  source: SourceName;
  source_priority: number;
}

function row(overrides: RowOverrides): RawPlayerStat {
  return {
    match_id: MATCH,
    player_id: PLAYER,
    player_name: "Test Player",
    club: "Testers FC",
    league: "EPL",
    season: "2025",
    gameweek: 1,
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
    is_final: false,
    raw_json: null,
    ...overrides,
  };
}

describe("normalisePlayer — empty input", () => {
  it("returns null when no rows are supplied", async () => {
    const out = await normalisePlayer(PLAYER, MATCH, [], { persistLog: false });
    expect(out).toBeNull();
  });
});

describe("normalisePlayer — priority resolution (numeric primary fields)", () => {
  it("prefers the lowest source_priority for mins_played", async () => {
    const rows = [
      row({ source: "sofascore", source_priority: 3, mins_played: 70, is_final: true }),
      row({ source: "api_football", source_priority: 1, mins_played: 90, is_final: true }),
      row({ source: "fbref", source_priority: 2, mins_played: 85, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.mins_played).toBe(90);
  });

  it("falls through to the next priority when the top source is missing", async () => {
    const rows = [
      row({ source: "fbref", source_priority: 2, saves: 5, is_final: true }),
      row({ source: "sofascore", source_priority: 3, saves: 7, is_final: false }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.saves).toBe(5);
  });

  it("within the same priority, prefers is_final over live", async () => {
    const rows = [
      row({ source: "fbref", source_priority: 2, penalty_saves: 0, is_final: false }),
      row({ source: "fbref", source_priority: 2, penalty_saves: 1, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.penalty_saves).toBe(1);
  });

  it("resolves all numeric primary fields independently (saves, penalty_misses, goals_conceded, own_goals)", async () => {
    const rows = [
      row({
        source: "api_football",
        source_priority: 1,
        is_final: true,
        saves: 4,
        penalty_misses: 1,
        goals_conceded: 2,
        own_goals: 1,
        mins_played: 90,
      }),
      row({
        source: "fbref",
        source_priority: 2,
        is_final: true,
        saves: 99,
        penalty_misses: 99,
        goals_conceded: 99,
        own_goals: 99,
        mins_played: 99,
      }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.saves).toBe(4);
    expect(out?.penalty_misses).toBe(1);
    expect(out?.goals_conceded).toBe(2);
    expect(out?.own_goals).toBe(1);
    expect(out?.mins_played).toBe(90);
  });
});

describe("normalisePlayer — conservative-min for goals & assists", () => {
  it("picks the LOWEST goal count when sources disagree by more than 1", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 3, is_final: true }),
      row({ source: "fbref", source_priority: 2, goals: 1, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    // spread is 2 > 1 → conservative_min
    expect(out?.goals).toBe(1);
  });

  it("uses priority pick when goal spread is exactly 1", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 2, is_final: true }),
      row({ source: "fbref", source_priority: 2, goals: 1, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    // spread = 1, not >1 → priority winner
    expect(out?.goals).toBe(2);
  });

  it("uses priority pick when goal counts agree", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 1, is_final: true }),
      row({ source: "fbref", source_priority: 2, goals: 1, is_final: true }),
      row({ source: "sofascore", source_priority: 3, goals: 1, is_final: false }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.goals).toBe(1);
  });

  it("applies the same conservative-min rule to assists", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, assists: 3, is_final: true }),
      row({ source: "sofascore", source_priority: 3, assists: 0, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.assists).toBe(0);
  });

  it("treats a single source as not in conflict", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 5, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.goals).toBe(5);
    expect(out?.assists).toBe(0);
  });
});

describe("normalisePlayer — strict-max for cards", () => {
  it("picks the HIGHEST yellow_cards across sources", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, yellow_cards: 0, is_final: true }),
      row({ source: "fbref", source_priority: 2, yellow_cards: 1, is_final: true }),
      row({ source: "sofascore", source_priority: 3, yellow_cards: 0, is_final: false }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.yellow_cards).toBe(1);
  });

  it("picks the HIGHEST red_cards even from the lowest-priority source", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, red_cards: 0, is_final: true }),
      row({ source: "whoscored", source_priority: 4, red_cards: 1, is_final: false }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.red_cards).toBe(1);
  });

  it("returns 0 when all sources report 0 cards", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, is_final: true }),
      row({ source: "fbref", source_priority: 2, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.yellow_cards).toBe(0);
    expect(out?.red_cards).toBe(0);
  });
});

describe("normalisePlayer — clean_sheet (any-true-wins)", () => {
  it("returns true if ANY source reports clean_sheet=true", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, clean_sheet: false, is_final: true }),
      row({ source: "fbref", source_priority: 2, clean_sheet: true, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.clean_sheet).toBe(true);
  });

  it("returns false if every source reports clean_sheet=false", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, clean_sheet: false, is_final: true }),
      row({ source: "fbref", source_priority: 2, clean_sheet: false, is_final: true }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.clean_sheet).toBe(false);
  });
});

describe("normalisePlayer — meta fields", () => {
  it("populates sources_used (deduped) and is_final (any source final)", async () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, is_final: false }),
      row({ source: "fbref", source_priority: 2, is_final: true }),
      row({ source: "fbref", source_priority: 2, is_final: false }),
    ];
    const out = await normalisePlayer(PLAYER, MATCH, rows, { persistLog: false });
    expect(out?.sources_used.sort()).toEqual(["api_football", "fbref"]);
    expect(out?.is_final).toBe(true);
  });

  it("threads gameweek_id through to the result", async () => {
    const rows = [row({ source: "api_football", source_priority: 1, is_final: true })];
    const out = await normalisePlayer(PLAYER, MATCH, rows, {
      gameweek_id: "gw-1",
      persistLog: false,
    });
    expect(out?.gameweek_id).toBe("gw-1");
  });
});

describe("normaliseAll", () => {
  it("groups by player+match and skips rows with no player_id", async () => {
    const rows: RawPlayerStat[] = [
      row({ source: "api_football", source_priority: 1, goals: 1, is_final: true }),
      row({ source: "fbref", source_priority: 2, goals: 1, is_final: true }),
      // different player, same match
      row({
        source: "api_football",
        source_priority: 1,
        goals: 0,
        is_final: true,
        player_id: PLAYER_B,
      }),
      // no player_id → must be skipped
      row({
        source: "sofascore",
        source_priority: 3,
        goals: 99,
        is_final: false,
        player_id: null,
      }),
    ];
    const out = await normaliseAll(rows, { persistLog: false });
    expect(out).toHaveLength(2);
    const ids = out.map((o) => o.player_id).sort();
    expect(ids).toEqual([PLAYER, PLAYER_B].sort());
  });
});
