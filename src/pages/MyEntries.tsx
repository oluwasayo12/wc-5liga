import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Gameweek } from "@/lib/team-types";
import PositionBadge from "@/components/play/PositionBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trophy, ChevronDown, ChevronUp, Inbox, Clock } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";

interface EntryPlayer {
  id: string;
  name: string;
  club: string;
  position: string;
}

interface ScoreRow {
  player_id: string;
  total_points: number | null;
  points_breakdown: Json | null;
}

interface EntryRow {
  id: string;
  ticket_number: string | null;
  players: Json;
  total_points: number | null;
  rank: number | null;
  created_at: string;
  gameweek_id: string;
  scores: ScoreRow[];
}

const SCORING_LABELS: Record<string, string> = {
  playing_61: "Played up to 61 min",
  playing_62: "Played 62+ min",
  full_90: "Played full 90 min",
  goals: "Goals",
  brace_bonus: "Bonus: 2 goals",
  hattrick_bonus: "Bonus: 3+ goals",
  assists: "Assists",
  clean_sheet: "Clean sheet",
  saves: "Saves (per 3)",
  penalty_saves: "Penalty save",
  penalty_misses: "Penalty miss",
  goals_conceded: "Goals conceded (per 2)",
  yellow_card: "Yellow card",
  red_card: "Red card",
  own_goals: "Own goal",
};

function getStatusBadge(gwStatus: string) {
  switch (gwStatus) {
    case "scored":
      return <Badge className="bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-100">Scored</Badge>;
    case "closed":
      return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-100">Live</Badge>;
    default:
      return <Badge variant="secondary">Pending</Badge>;
  }
}

function parsePlayers(players: Json): EntryPlayer[] {
  if (Array.isArray(players)) {
    return players as unknown as EntryPlayer[];
  }
  return [];
}

function parseBreakdown(bd: Json | null): Record<string, number> {
  if (bd && typeof bd === "object" && !Array.isArray(bd)) {
    return bd as Record<string, number>;
  }
  return {};
}

const PRIZE_MAP: Record<number, string> = { 1: "₦50,000", 2: "₦25,000", 3: "₦10,000" };

const MyEntries = () => {
  const [league, setLeague] = useState("EPL");
  const [selectedGwId, setSelectedGwId] = useState<string | null>(null);
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);

  const { user } = useAuth();

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["all-gameweeks", league],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("league", league)
        .order("gw_number", { ascending: false });
      if (error) throw error;
      return data as Gameweek[];
    },
  });

  // Default to latest GW
  const activeGwId = selectedGwId || gameweeks[0]?.id || null;
  const activeGw = gameweeks.find((g) => g.id === activeGwId) ?? null;

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["my-entries", user?.id, activeGwId],
    enabled: !!user && !!activeGwId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entries")
        .select("id, ticket_number, players, total_points, rank, created_at, gameweek_id, scores(player_id, total_points, points_breakdown)")
        .eq("user_id", user!.id)
        .eq("gameweek_id", activeGwId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as unknown as EntryRow[];
    },
  });

  const summary = useMemo(() => {
    if (entries.length === 0) return null;
    const best = Math.max(...entries.map((e) => e.total_points ?? 0));
    const bestRank = entries.reduce<number | null>((min, e) => {
      if (e.rank == null) return min;
      return min == null ? e.rank : Math.min(min, e.rank);
    }, null);
    return { count: entries.length, bestScore: best, bestRank };
  }, [entries]);

  // Total entries for rank display (mock — use entry count from this GW)
  const totalEntriesLabel = "entries";

  if (!user) {
    return (
      <div className="container py-16 text-center">
        <h1 className="text-2xl font-bold mb-2">My Entries</h1>
        <p className="text-muted-foreground mb-6">Log in to see your entries.</p>
        <Link to="/login"><Button>Login</Button></Link>
      </div>
    );
  }

  return (
    <div className="container py-6 max-w-3xl">
      <h1 className="text-2xl font-bold mb-6">My Entries</h1>

      {/* League tabs */}
      <div className="flex gap-1 p-1 rounded-md bg-muted mb-4">
        {["EPL", "La Liga"].map((l) => (
          <button
            key={l}
            onClick={() => { setLeague(l); setSelectedGwId(null); }}
            className={`flex-1 text-sm font-medium py-2 rounded-md transition-colors ${
              league === l ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {/* GW selector */}
      <div className="flex items-center gap-3 mb-4">
        <Select value={activeGwId ?? ""} onValueChange={setSelectedGwId}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Select Gameweek" />
          </SelectTrigger>
          <SelectContent>
            {gameweeks.map((gw) => (
              <SelectItem key={gw.id} value={gw.id}>
                GW{gw.gw_number} — {gw.status === "scored" ? "Final" : gw.status === "closed" ? "Live" : "Open"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {activeGw && getStatusBadge(activeGw.status)}
      </div>

      {/* Summary bar */}
      {summary && (
        <div className="flex items-center gap-4 p-3 rounded-md bg-card border mb-6 text-sm">
          <span className="font-medium">{summary.count} {summary.count === 1 ? "entry" : "entries"} this gameweek</span>
          <span className="text-muted-foreground">·</span>
          <span>Best score: <strong>{activeGw?.status === "open" ? "--" : `${summary.bestScore}pts`}</strong></span>
          {summary.bestRank && (
            <>
              <span className="text-muted-foreground">·</span>
              <span>Rank: <strong>#{summary.bestRank}</strong></span>
            </>
          )}
        </div>
      )}

      {/* Entries */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-lg bg-muted animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center text-center py-16">
          <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mb-4">
            <Inbox className="h-10 w-10 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-bold mb-1">No entries yet for GW{activeGw?.gw_number ?? "?"}</h3>
          <p className="text-muted-foreground text-sm mb-6">Pick your 5 best players and compete for prizes.</p>
          <Link to="/play"><Button>Play Now →</Button></Link>
        </div>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => {
            const players = parsePlayers(entry.players);
            const isExpanded = expandedEntry === entry.id;
            const isScored = activeGw?.status === "scored";
            const isWinner = isScored && entry.rank != null && entry.rank <= 3;
            const prize = isWinner ? PRIZE_MAP[entry.rank!] : null;

            return (
              <div key={entry.id} className={`rounded-lg border bg-card overflow-hidden ${isWinner ? "ring-2 ring-amber-400" : ""}`}>
                <div className="p-4">
                  {/* Top row */}
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-sm tracking-wide">{entry.ticket_number}</span>
                        {activeGw && getStatusBadge(activeGw.status)}
                      </div>
                      <span
                        className="flex items-center gap-1 text-xs text-muted-foreground"
                        title={`Submitted ${new Date(entry.created_at).toLocaleString()}`}
                      >
                        <Clock className="h-3 w-3" />
                        Submitted {new Date(entry.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-black">{isScored || activeGw?.status === "closed" ? (entry.total_points ?? 0) : "--"}</p>
                      <p className="text-xs text-muted-foreground">pts</p>
                    </div>
                  </div>

                  {/* Player strip */}
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {players.map((p) => (
                      <div key={p.id} className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted text-xs">
                        <PositionBadge position={p.position} />
                        <span className="font-medium truncate max-w-[100px]">{p.name}</span>
                      </div>
                    ))}
                  </div>

                  {/* Bottom row */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {entry.rank != null && (
                        <span className="text-sm text-muted-foreground">
                          #{entry.rank} {totalEntriesLabel}
                        </span>
                      )}
                      {isWinner && (
                        <span className="flex items-center gap-1 text-sm font-semibold text-amber-600">
                          <Trophy className="h-4 w-4" /> {prize}
                        </span>
                      )}
                    </div>

                    {(isScored || activeGw?.status === "closed") && entry.scores?.length > 0 && (
                      <button
                        onClick={() => setExpandedEntry(isExpanded ? null : entry.id)}
                        className="flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        {isExpanded ? "Hide" : "Show"} breakdown
                        {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded breakdown */}
                {isExpanded && entry.scores?.length > 0 && (
                  <div className="border-t bg-muted/30 p-4 space-y-4">
                    {players.map((player) => {
                      const score = entry.scores.find((s) => s.player_id === player.id);
                      const breakdown = parseBreakdown(score?.points_breakdown ?? null);
                      const breakdownEntries = Object.entries(breakdown).filter(([, v]) => v !== 0);

                      return (
                        <div key={player.id}>
                          <div className="flex items-center gap-2 mb-2">
                            <PositionBadge position={player.position} />
                            <span className="font-medium text-sm">{player.name}</span>
                            <span className="ml-auto font-bold text-sm">{score?.total_points ?? 0}pts</span>
                          </div>
                          {breakdownEntries.length > 0 ? (
                            <div className="ml-8 space-y-1">
                              {breakdownEntries.map(([key, val]) => (
                                <div key={key} className="flex justify-between text-xs text-muted-foreground">
                                  <span>{SCORING_LABELS[key] ?? key}</span>
                                  <span className={val > 0 ? "text-emerald-600 font-medium" : "text-destructive font-medium"}>
                                    {val > 0 ? `+${val}` : val}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="ml-8 text-xs text-muted-foreground">No breakdown available</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyEntries;
