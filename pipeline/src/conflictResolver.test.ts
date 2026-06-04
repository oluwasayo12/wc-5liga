/**
 * Unit tests for src/conflictResolver.ts — focuses on the four detector
 * triggers that flag rows for human review:
 *
 *   • goals: any pair of sources differs by MORE than 1
 *   • clean_sheet: bool disagreement, but only when match score is known
 *   • red_cards: one source >0, another =0
 *   • mins_played: any pair of sources differs by MORE than 15
 *
 * Tests only the pure `detectConflicts` function — `persistConflicts` is
 * a thin wrapper around the (mocked) Supabase client and isn't worth
 * exercising at the unit level.
 */
import { describe, it, expect } from "vitest";
import { detectConflicts } from "./conflictResolver";
import type { RawPlayerStat, SourceName } from "./types";

const PLAYER = "11111111-1111-1111-1111-111111111111";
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
    mins_played: 90,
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
    is_final: true,
    raw_json: null,
    ...overrides,
  };
}

describe("detectConflicts — short-circuit", () => {
  it("returns no conflicts for fewer than 2 rows", () => {
    expect(detectConflicts(PLAYER, MATCH, [])).toEqual([]);
    expect(
      detectConflicts(PLAYER, MATCH, [row({ source: "api_football", source_priority: 1 })]),
    ).toEqual([]);
  });
});

describe("detectConflicts — goals trigger (spread > 1)", () => {
  it("flags when sources differ by 2 or more goals", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 3 }),
      row({ source: "fbref", source_priority: 2, goals: 1 }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows);
    const goalsConflicts = conflicts.filter((c) => c.field === "goals");
    expect(goalsConflicts).toHaveLength(1);
    expect(goalsConflicts[0]).toMatchObject({
      player_id: PLAYER,
      match_id: MATCH,
      field: "goals",
      source_a: "api_football",
      value_a: 3,
      source_b: "fbref",
      value_b: 1,
    });
  });

  it("does NOT flag when sources differ by exactly 1", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 2 }),
      row({ source: "fbref", source_priority: 2, goals: 1 }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows);
    expect(conflicts.filter((c) => c.field === "goals")).toHaveLength(0);
  });

  it("does NOT flag when goals agree", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 1 }),
      row({ source: "fbref", source_priority: 2, goals: 1 }),
    ];
    expect(detectConflicts(PLAYER, MATCH, rows)).toHaveLength(0);
  });
});

describe("detectConflicts — clean_sheet trigger (only if score known)", () => {
  it("flags clean_sheet bool disagreement when score is known", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, clean_sheet: true }),
      row({ source: "fbref", source_priority: 2, clean_sheet: false }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows, {
      matchScore: { hasScore: true },
    });
    const cs = conflicts.filter((c) => c.field === "clean_sheet");
    expect(cs).toHaveLength(1);
    expect(cs[0]).toMatchObject({
      field: "clean_sheet",
      value_a: true,
      value_b: false,
    });
  });

  it("does NOT flag clean_sheet disagreement when score is unknown", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, clean_sheet: true }),
      row({ source: "fbref", source_priority: 2, clean_sheet: false }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows);
    expect(conflicts.filter((c) => c.field === "clean_sheet")).toHaveLength(0);
  });

  it("does NOT flag when both sources agree on clean_sheet", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, clean_sheet: true }),
      row({ source: "fbref", source_priority: 2, clean_sheet: true }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows, {
      matchScore: { hasScore: true },
    });
    expect(conflicts.filter((c) => c.field === "clean_sheet")).toHaveLength(0);
  });
});

describe("detectConflicts — red_cards trigger (one >0, the other 0)", () => {
  it("flags when one source reports a red and the other does not", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, red_cards: 1 }),
      row({ source: "fbref", source_priority: 2, red_cards: 0 }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows);
    const rc = conflicts.filter((c) => c.field === "red_cards");
    expect(rc).toHaveLength(1);
    expect(rc[0]).toMatchObject({ value_a: 1, value_b: 0 });
  });

  it("flags symmetrically (zero in source A, red in source B)", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, red_cards: 0 }),
      row({ source: "fbref", source_priority: 2, red_cards: 1 }),
    ];
    const rc = detectConflicts(PLAYER, MATCH, rows).filter((c) => c.field === "red_cards");
    expect(rc).toHaveLength(1);
  });

  it("does NOT flag when both sources report a red card", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, red_cards: 1 }),
      row({ source: "fbref", source_priority: 2, red_cards: 1 }),
    ];
    expect(
      detectConflicts(PLAYER, MATCH, rows).filter((c) => c.field === "red_cards"),
    ).toHaveLength(0);
  });

  it("does NOT flag when neither source reports a red card", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, red_cards: 0 }),
      row({ source: "fbref", source_priority: 2, red_cards: 0 }),
    ];
    expect(detectConflicts(PLAYER, MATCH, rows)).toHaveLength(0);
  });
});

describe("detectConflicts — mins_played trigger (spread > 15)", () => {
  it("flags when minutes differ by more than 15", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, mins_played: 90 }),
      row({ source: "fbref", source_priority: 2, mins_played: 70 }),
    ];
    const mp = detectConflicts(PLAYER, MATCH, rows).filter((c) => c.field === "mins_played");
    expect(mp).toHaveLength(1);
    expect(mp[0]).toMatchObject({ value_a: 90, value_b: 70 });
  });

  it("does NOT flag when minutes differ by exactly 15", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, mins_played: 90 }),
      row({ source: "fbref", source_priority: 2, mins_played: 75 }),
    ];
    expect(
      detectConflicts(PLAYER, MATCH, rows).filter((c) => c.field === "mins_played"),
    ).toHaveLength(0);
  });

  it("does NOT flag when minutes agree", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, mins_played: 90 }),
      row({ source: "fbref", source_priority: 2, mins_played: 90 }),
    ];
    expect(detectConflicts(PLAYER, MATCH, rows)).toHaveLength(0);
  });
});

describe("detectConflicts — multi-trigger interaction", () => {
  it("flags every triggered field independently across all source pairs", () => {
    const rows = [
      row({
        source: "api_football",
        source_priority: 1,
        goals: 3,
        red_cards: 1,
        mins_played: 90,
        clean_sheet: true,
      }),
      row({
        source: "fbref",
        source_priority: 2,
        goals: 1,
        red_cards: 0,
        mins_played: 70,
        clean_sheet: false,
      }),
    ];
    const conflicts = detectConflicts(PLAYER, MATCH, rows, {
      matchScore: { hasScore: true },
      gameweek_id: "gw-1",
    });
    const fields = conflicts.map((c) => c.field).sort();
    expect(fields).toEqual(["clean_sheet", "goals", "mins_played", "red_cards"]);
    // gameweek_id propagates onto each conflict row
    for (const c of conflicts) {
      expect(c.gameweek_id).toBe("gw-1");
    }
  });

  it("evaluates every pair when there are 3+ sources", () => {
    const rows = [
      row({ source: "api_football", source_priority: 1, goals: 3 }),
      row({ source: "fbref", source_priority: 2, goals: 1 }),
      row({ source: "sofascore", source_priority: 3, goals: 0 }),
    ];
    // pairs: (af,fb)=2, (af,ss)=3, (fb,ss)=1 → first two trigger
    const goalsConflicts = detectConflicts(PLAYER, MATCH, rows).filter(
      (c) => c.field === "goals",
    );
    expect(goalsConflicts).toHaveLength(2);
  });
});
