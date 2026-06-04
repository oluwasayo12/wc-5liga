/**
 * Unit tests for src/scoringEngine.ts — exercises the FULL 5Liga rubric
 * across every position × every stat to lock the engine behaviour in.
 *
 * Rubric reference:
 *   appearance       1pt > 0 mins
 *   appearance_60    +1pt at 60+ mins (so 60+ = 2)
 *   full_90          +1pt at 90+ mins
 *   goals            GK/DEF=7 · MID=5 · FWD=4 each
 *   brace_bonus      +4pt for exactly 2
 *   hattrick_bonus   +7pt for 3+ (replaces brace)
 *   assists          3pt each
 *   clean_sheet      GK/DEF 4pt · MID 1pt · FWD 0
 *   saves_bonus      GK only: floor(saves/3), threshold ≥3
 *   penalty_saves    GK only stat: 5pt each (engine awards regardless)
 *   penalty_miss     −2pt each
 *   gc_deduction     GK/DEF: −floor(goals_conceded / 2) when ≥2
 *   yellow_card      −1pt each
 *   red_card         −3pt
 *   own_goal         −2pt each
 *   total clamped at 0 minimum
 */
import { describe, it, expect } from "vitest";
import {
  calculatePoints,
  type NormalisedScoringStats,
  type Position,
} from "./scoringEngine";

const POSITIONS: Position[] = ["GK", "DEF", "MID", "FWD"];

function s(overrides: Partial<NormalisedScoringStats> = {}): NormalisedScoringStats {
  return {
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
    ...overrides,
  };
}

describe("calculatePoints — appearance points", () => {
  it("DNP (0 mins): 0 points", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 0 }), pos);
      expect(r.total).toBe(0);
      expect(r.breakdown.appearance).toBeUndefined();
      expect(r.breakdown.appearance_60).toBeUndefined();
      expect(r.breakdown.full_90).toBeUndefined();
    }
  });

  it("1–59 mins: 1pt appearance, no 60/90 bonus", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 30 }), pos);
      expect(r.total).toBe(1);
      expect(r.breakdown.appearance).toBe(1);
    }
  });

  it("exactly 60 mins: 2pt (appearance_60)", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 60 }), pos);
      expect(r.total).toBe(2);
      expect(r.breakdown.appearance_60).toBe(2);
    }
  });

  it("exactly 90 mins: 3pt (appearance_60 + full_90)", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90 }), pos);
      expect(r.total).toBe(3);
      expect(r.breakdown.appearance_60).toBe(2);
      expect(r.breakdown.full_90).toBe(1);
    }
  });
});

describe("calculatePoints — goals (per-position scale)", () => {
  it.each([
    ["GK", 7],
    ["DEF", 7],
    ["MID", 5],
    ["FWD", 4],
  ] as Array<[Position, number]>)("a single goal awards %s × 1 = %d", (pos, expected) => {
    const r = calculatePoints(s({ mins_played: 90, goals: 1 }), pos);
    // 3 (full appearance) + goal points
    expect(r.breakdown.goals).toBe(expected);
    expect(r.total).toBe(3 + expected);
  });

  it("a brace adds +4 brace_bonus (no hat-trick bonus)", () => {
    const r = calculatePoints(s({ mins_played: 90, goals: 2 }), "FWD");
    // 3 + 2*4 + 4 = 15
    expect(r.breakdown.goals).toBe(8);
    expect(r.breakdown.brace_bonus).toBe(4);
    expect(r.breakdown.hattrick_bonus).toBeUndefined();
    expect(r.total).toBe(15);
  });

  it("a hat-trick adds +7 hattrick_bonus and OMITS brace_bonus", () => {
    const r = calculatePoints(s({ mins_played: 90, goals: 3 }), "FWD");
    // 3 + 3*4 + 7 = 22
    expect(r.breakdown.goals).toBe(12);
    expect(r.breakdown.hattrick_bonus).toBe(7);
    expect(r.breakdown.brace_bonus).toBeUndefined();
    expect(r.total).toBe(22);
  });

  it("4 goals = quad goal points + 7 hattrick bonus (no extra)", () => {
    const r = calculatePoints(s({ mins_played: 90, goals: 4 }), "MID");
    // 3 + 4*5 + 7 = 30
    expect(r.breakdown.goals).toBe(20);
    expect(r.breakdown.hattrick_bonus).toBe(7);
    expect(r.total).toBe(30);
  });

  it("GK scoring a goal awards the 7pt scale", () => {
    const r = calculatePoints(s({ mins_played: 90, goals: 1 }), "GK");
    expect(r.breakdown.goals).toBe(7);
  });
});

describe("calculatePoints — assists", () => {
  it("3pt per assist for every position", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, assists: 2 }), pos);
      expect(r.breakdown.assists).toBe(6);
    }
  });

  it("0 assists adds nothing", () => {
    const r = calculatePoints(s({ mins_played: 90, assists: 0 }), "MID");
    expect(r.breakdown.assists).toBeUndefined();
  });
});

describe("calculatePoints — clean sheet", () => {
  it("GK + clean sheet: +4", () => {
    const r = calculatePoints(s({ mins_played: 90, clean_sheet: true }), "GK");
    expect(r.breakdown.clean_sheet).toBe(4);
  });

  it("DEF + clean sheet: +4", () => {
    const r = calculatePoints(s({ mins_played: 90, clean_sheet: true }), "DEF");
    expect(r.breakdown.clean_sheet).toBe(4);
  });

  it("MID + clean sheet: +1", () => {
    const r = calculatePoints(s({ mins_played: 90, clean_sheet: true }), "MID");
    expect(r.breakdown.clean_sheet).toBe(1);
  });

  it("FWD + clean sheet: 0pt (no entry in breakdown)", () => {
    const r = calculatePoints(s({ mins_played: 90, clean_sheet: true }), "FWD");
    expect(r.breakdown.clean_sheet).toBeUndefined();
  });

  it("clean_sheet=false adds nothing", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, clean_sheet: false }), pos);
      expect(r.breakdown.clean_sheet).toBeUndefined();
    }
  });
});

describe("calculatePoints — GK saves bonus", () => {
  it("0–2 saves: no bonus", () => {
    const r = calculatePoints(s({ mins_played: 90, saves: 2 }), "GK");
    expect(r.breakdown.saves_bonus).toBeUndefined();
  });

  it("3 saves: +1 bonus", () => {
    const r = calculatePoints(s({ mins_played: 90, saves: 3 }), "GK");
    expect(r.breakdown.saves_bonus).toBe(1);
  });

  it("6 saves: +2 bonus", () => {
    const r = calculatePoints(s({ mins_played: 90, saves: 6 }), "GK");
    expect(r.breakdown.saves_bonus).toBe(2);
  });

  it("8 saves: still +2 (floor)", () => {
    const r = calculatePoints(s({ mins_played: 90, saves: 8 }), "GK");
    expect(r.breakdown.saves_bonus).toBe(2);
  });

  it("non-GK positions never get a saves bonus, even with many saves", () => {
    for (const pos of ["DEF", "MID", "FWD"] as Position[]) {
      const r = calculatePoints(s({ mins_played: 90, saves: 9 }), pos);
      expect(r.breakdown.saves_bonus).toBeUndefined();
    }
  });
});

describe("calculatePoints — penalty saves & penalty misses", () => {
  it("each penalty save: +5", () => {
    const r = calculatePoints(s({ mins_played: 90, penalty_saves: 2 }), "GK");
    expect(r.breakdown.penalty_saves).toBe(10);
  });

  it("each penalty miss: −2 (any position)", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, penalty_misses: 2 }), pos);
      expect(r.breakdown.penalty_miss).toBe(-4);
    }
  });
});

describe("calculatePoints — goals conceded deduction (GK/DEF only)", () => {
  it("GK: 0–1 conceded — no deduction", () => {
    const r = calculatePoints(s({ mins_played: 90, goals_conceded: 1 }), "GK");
    expect(r.breakdown.goals_conceded).toBeUndefined();
  });

  it("GK: 2 conceded → −1", () => {
    const r = calculatePoints(s({ mins_played: 90, goals_conceded: 2 }), "GK");
    expect(r.breakdown.goals_conceded).toBe(-1);
  });

  it("GK: 4 conceded → −2", () => {
    const r = calculatePoints(s({ mins_played: 90, goals_conceded: 4 }), "GK");
    expect(r.breakdown.goals_conceded).toBe(-2);
  });

  it("GK: 5 conceded → −2 (floor)", () => {
    const r = calculatePoints(s({ mins_played: 90, goals_conceded: 5 }), "GK");
    expect(r.breakdown.goals_conceded).toBe(-2);
  });

  it("DEF: same scale as GK", () => {
    const r = calculatePoints(s({ mins_played: 90, goals_conceded: 4 }), "DEF");
    expect(r.breakdown.goals_conceded).toBe(-2);
  });

  it("MID/FWD: never penalised regardless of goals_conceded", () => {
    for (const pos of ["MID", "FWD"] as Position[]) {
      const r = calculatePoints(s({ mins_played: 90, goals_conceded: 6 }), pos);
      expect(r.breakdown.goals_conceded).toBeUndefined();
    }
  });
});

describe("calculatePoints — cards & own goals", () => {
  it("yellow_cards: −1 each (any position)", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, yellow_cards: 2 }), pos);
      expect(r.breakdown.yellow_card).toBe(-2);
    }
  });

  it("red_card: −3 (flat, any position, regardless of count)", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, red_cards: 1 }), pos);
      expect(r.breakdown.red_card).toBe(-3);
      const r2 = calculatePoints(s({ mins_played: 90, red_cards: 99 }), pos);
      expect(r2.breakdown.red_card).toBe(-3);
    }
  });

  it("own_goals: −2 each", () => {
    for (const pos of POSITIONS) {
      const r = calculatePoints(s({ mins_played: 90, own_goals: 2 }), pos);
      expect(r.breakdown.own_goals).toBe(-4);
    }
  });
});

describe("calculatePoints — total clamped at 0", () => {
  it("never returns a negative total even with massive deductions", () => {
    const r = calculatePoints(
      s({
        mins_played: 0, // no appearance
        red_cards: 1, // -3
        own_goals: 5, // -10
        yellow_cards: 5, // -5
        penalty_misses: 5, // -10
      }),
      "FWD",
    );
    expect(r.total).toBe(0);
    // breakdown still records the negative entries
    expect(r.breakdown.red_card).toBe(-3);
    expect(r.breakdown.own_goals).toBe(-10);
  });
});

describe("calculatePoints — full integration scenarios", () => {
  it("GK 90' + clean sheet + 6 saves + 1 PK save + 1 conceded", () => {
    const r = calculatePoints(
      s({ mins_played: 90, clean_sheet: true, saves: 6, penalty_saves: 1, goals_conceded: 1 }),
      "GK",
    );
    // 3 + 4 (CS) + 2 (saves) + 5 (PK save) = 14, no conceded deduction (1 < 2)
    expect(r.total).toBe(14);
    expect(r.breakdown.goals_conceded).toBeUndefined();
  });

  it("DEF 90' + 1 goal + 1 assist + clean sheet + yellow", () => {
    const r = calculatePoints(
      s({ mins_played: 90, goals: 1, assists: 1, clean_sheet: true, yellow_cards: 1 }),
      "DEF",
    );
    // 3 + 7 + 3 + 4 - 1 = 16
    expect(r.total).toBe(16);
  });

  it("MID 75' + 2 goals + clean sheet", () => {
    const r = calculatePoints(
      s({ mins_played: 75, goals: 2, clean_sheet: true }),
      "MID",
    );
    // 60-bonus only (no 90): 2 + 2*5 + 4 (brace) + 1 (CS) = 17
    expect(r.total).toBe(17);
    expect(r.breakdown.full_90).toBeUndefined();
  });

  it("FWD 90' + hat-trick + 2 assists + yellow", () => {
    const r = calculatePoints(
      s({ mins_played: 90, goals: 3, assists: 2, yellow_cards: 1 }),
      "FWD",
    );
    // 3 + 12 + 7 + 6 - 1 = 27
    expect(r.total).toBe(27);
  });

  it("DEF 90' + 6 conceded + red card", () => {
    const r = calculatePoints(
      s({ mins_played: 90, goals_conceded: 6, red_cards: 1 }),
      "DEF",
    );
    // 3 - 3 (red) - 3 (floor 6/2) = -3 → clamped to 0
    expect(r.total).toBe(0);
    expect(r.breakdown.goals_conceded).toBe(-3);
  });
});
