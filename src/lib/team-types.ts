import { Tables } from "@/integrations/supabase/types";

export type Player = Tables<"players">;
export type Gameweek = Tables<"gameweeks">;
export type Nation = Tables<"nations">;
export type WCMatchDayConfig = Tables<"wc_match_day_config">;

export type Position = "GK" | "DEF" | "MID" | "FWD";

export const POSITION_COLORS: Record<Position, string> = {
  GK: "bg-amber-100 text-amber-800 border-amber-300",
  DEF: "bg-blue-100 text-blue-800 border-blue-300",
  MID: "bg-green-100 text-green-800 border-green-300",
  FWD: "bg-red-100 text-red-800 border-red-300",
};

export const MAX_TEAM_SIZE = 5;
export const MAX_OUTFIELD = 4;
export const MAX_GK = 1;
export const MAX_ENTRIES = 10;

// World Cup 2026
export const WC_LEAGUE = "WC2026";
export const WC_WINDOW_START = new Date("2026-06-11T00:00:00Z");
export const WC_WINDOW_END = new Date("2026-07-19T23:59:59Z");

export function isInWcWindow(now: Date = new Date()): boolean {
  return now >= WC_WINDOW_START && now <= WC_WINDOW_END;
}
