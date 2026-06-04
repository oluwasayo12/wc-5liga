import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Gameweek } from "@/lib/team-types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy, Medal, Award, Check, ChevronDown, RefreshCw, Info } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface LeaderboardRow {
  rank: number;
  ticket_number?: string;
  user_id: string;
  display_name: string;
  total_points: number;
  gws_played?: number;
  eligible?: boolean;
  submitted_at?: string;
}

function formatSubmitted(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

interface CallerBest {
  rank: number | null;
  total_points: number | null;
}

const PRIZES: Record<number, string> = { 1: "₦100,000", 2: "₦75,000", 3: "₦50,000" };
for (let i = 4; i <= 10; i++) PRIZES[i] = "₦10,000";
for (let i = 11; i <= 20; i++) PRIZES[i] = "₦5,000";
for (let i = 21; i <= 30; i++) PRIZES[i] = "₦1,000";

const PRIZE_TABLE = [
  { range: "1st", prize: "₦100,000" }, { range: "2nd", prize: "₦75,000" }, { range: "3rd", prize: "₦50,000" },
  { range: "4th – 10th", prize: "₦10,000 each" }, { range: "11th – 20th", prize: "₦5,000 airtime" }, { range: "21st – 30th", prize: "₦1,000 airtime" },
];

function maskName(name: string, rank: number): string {
  if (rank <= 10) return name;
  if (name.length <= 3) return name[0] + "***";
  return name.slice(0, 3) + "***";
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-100 text-amber-700"><Trophy className="h-4 w-4" /></span>;
  if (rank === 2) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-500"><Medal className="h-4 w-4" /></span>;
  if (rank === 3) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-100 text-orange-600"><Award className="h-4 w-4" /></span>;
  return <span className="w-7 text-center text-sm font-medium text-muted-foreground">#{rank}</span>;
}

function PrizeTable() {
  return (
    <div className="space-y-2">
      <h3 className="font-bold text-sm">Prize Structure</h3>
      <div className="space-y-1.5">
        {PRIZE_TABLE.map((row) => (
          <div key={row.range} className="flex justify-between text-sm py-1.5 px-3 rounded-md bg-muted/50">
            <span className="text-muted-foreground">{row.range}</span>
            <span className="font-semibold">{row.prize}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

const Leaderboard = () => {
  const [league, setLeague] = useState("EPL");
  const [selectedGwId, setSelectedGwId] = useState<string | null>(null);
  const [tab, setTab] = useState<"gameweek" | "season">("gameweek");
  const [page, setPage] = useState(1);
  const [lastUpdated, setLastUpdated] = useState(Date.now());
  const [lastUpdatedText, setLastUpdatedText] = useState("just now");
  const [changedRanks, setChangedRanks] = useState<Map<string, "up" | "down">>(new Map());
  const prevRowsRef = useRef<LeaderboardRow[]>([]);
  const isMobile = useIsMobile();

  const { user } = useAuth();

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["all-gameweeks", league],
    queryFn: async () => {
      const { data, error } = await supabase.from("gameweeks").select("*").eq("league", league).order("gw_number", { ascending: false });
      if (error) throw error;
      return data as Gameweek[];
    },
  });

  const activeGwId = selectedGwId || gameweeks[0]?.id || null;
  const activeGw = gameweeks.find((g) => g.id === activeGwId) ?? null;
  const isLive = activeGw?.status === "closed";

  const { data: leaderboardData, isLoading, refetch } = useQuery({
    queryKey: ["leaderboard", tab, league, activeGwId, page],
    enabled: tab === "season" || !!activeGwId,
    queryFn: async () => {
      const params: Record<string, string> = { type: tab, league, page: String(page) };
      if (tab === "gameweek" && activeGwId) params.gameweek_id = activeGwId;
      if (tab === "season") params.season = "2025/26";
      const queryString = new URLSearchParams(params).toString();
      const res = await supabase.functions.invoke(`leaderboard?${queryString}`, {});
      if (res.error) throw res.error;
      setLastUpdated(Date.now());
      return res.data as { rows: LeaderboardRow[]; total: number; caller_best: CallerBest | null };
    },
  });

  // Auto-poll every 60s when live
  useEffect(() => {
    if (!isLive) return;
    const id = setInterval(() => { refetch(); }, 60000);
    return () => clearInterval(id);
  }, [isLive, refetch]);

  // Update "last updated" text
  useEffect(() => {
    const id = setInterval(() => setLastUpdatedText(timeAgo(lastUpdated)), 10000);
    return () => clearInterval(id);
  }, [lastUpdated]);

  // Realtime subscription for entries
  useEffect(() => {
    if (!activeGwId || !isLive) return;
    const channel = supabase
      .channel(`entries-${activeGwId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "entries", filter: `gameweek_id=eq.${activeGwId}` }, () => {
        refetch();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeGwId, isLive, refetch]);

  // Detect rank changes for animation
  const rows = leaderboardData?.rows ?? [];
  useEffect(() => {
    const prevMap = new Map(prevRowsRef.current.map((r) => [`${r.user_id}-${r.ticket_number}`, r.rank]));
    const changes = new Map<string, "up" | "down">();
    for (const row of rows) {
      const key = `${row.user_id}-${row.ticket_number}`;
      const prevRank = prevMap.get(key);
      if (prevRank !== undefined && prevRank !== row.rank) {
        changes.set(key, row.rank < prevRank ? "up" : "down");
      }
    }
    if (changes.size > 0) {
      setChangedRanks(changes);
      setTimeout(() => setChangedRanks(new Map()), 2000);
    }
    prevRowsRef.current = rows;
  }, [rows]);

  const total = leaderboardData?.total ?? 0;
  const callerBest = leaderboardData?.caller_best;
  const hasMore = page * 50 < total;

  return (
    <div className="container py-6 max-w-5xl">
      <h1 className="text-2xl font-bold mb-6">Leaderboard</h1>

      {/* League toggle */}
      <div className="flex gap-1 p-1 rounded-md bg-muted mb-4 max-w-xs">
        {["EPL", "La Liga"].map((l) => (
          <button key={l} onClick={() => { setLeague(l); setSelectedGwId(null); setPage(1); }}
            className={`flex-1 text-sm font-medium py-2.5 min-h-[44px] rounded-md transition-colors ${league === l ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      {/* Tab toggle */}
      <div className="flex gap-1 p-1 rounded-md bg-muted mb-4 max-w-xs">
        {([["gameweek", "Gameweek"], ["season", "Season"]] as const).map(([key, label]) => (
          <button key={key} onClick={() => { setTab(key); setPage(1); }}
            className={`flex-1 text-sm font-medium py-2.5 min-h-[44px] rounded-md transition-colors ${tab === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* GW selector */}
      {tab === "gameweek" && (
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <Select value={activeGwId ?? ""} onValueChange={(v) => { setSelectedGwId(v); setPage(1); }}>
            <SelectTrigger className="w-[200px] h-11">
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

          {activeGw && isLive && (
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <span className="text-sm font-medium text-emerald-600">Live — updating</span>
            </div>
          )}
          {activeGw?.status === "scored" && <Badge variant="secondary" className="font-semibold">Final</Badge>}

          <div className="flex items-center gap-1.5 text-xs text-muted-foreground ml-auto">
            <RefreshCw className="h-3 w-3" />
            Last updated: {lastUpdatedText}
          </div>
        </div>
      )}

      {/* Caller best */}
      {callerBest && callerBest.rank != null && (
        <div className="p-3 rounded-md bg-primary/5 border border-primary/20 mb-4 text-sm font-medium flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary" />
          Your best: #{callerBest.rank} · {callerBest.total_points}pts
        </div>
      )}

      <div className={`${isMobile ? "" : "grid grid-cols-4 gap-6"}`}>
        <div className={isMobile ? "" : "col-span-3"}>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-md" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <p className="text-lg font-medium mb-1">No entries yet</p>
              <p className="text-sm">Leaderboard will populate once entries are submitted.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-2 px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider border-b"
                style={{ gridTemplateColumns: tab === "gameweek" ? "50px 1fr 1fr 70px 90px" : "50px 1fr 80px 80px 80px" }}>
                <span className="flex items-center gap-1">
                  Rank
                  {tab === "gameweek" && (
                    <TooltipProvider delayDuration={150}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" aria-label="Tiebreaker rule" className="text-muted-foreground hover:text-foreground">
                            <Info className="h-3 w-3" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[220px] text-xs">
                          If two entries have the same score, the one submitted earlier is ranked higher.
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )}
                </span>
                {tab === "gameweek" ? (<><span>Ticket</span><span>Manager</span><span className="text-right">Score</span><span className="text-right">Prize</span></>) :
                  (<><span>Manager</span><span className="text-center">GWs</span><span className="text-right">Points</span><span className="text-center">Eligible</span></>)}
              </div>

              <div className="divide-y">
                {rows.map((row) => {
                  const isMe = user?.id === row.user_id;
                  const key = `${row.user_id}-${row.ticket_number}`;
                  const change = changedRanks.get(key);
                  let rowBg = isMe ? "bg-primary/5" : "hover:bg-muted/30";
                  if (change === "up") rowBg = "bg-emerald-50 transition-colors duration-1000";
                  else if (change === "down") rowBg = "bg-red-50 transition-colors duration-1000";

                  return (
                    <div key={`${row.rank}-${key}`}
                      className={`grid gap-2 px-3 py-3 items-center text-sm ${rowBg}`}
                      style={{ gridTemplateColumns: tab === "gameweek" ? "50px 1fr 1fr 70px 90px" : "50px 1fr 80px 80px 80px" }}>
                      <div className="flex items-center"><RankBadge rank={row.rank} /></div>
                      {tab === "gameweek" ? (
                        <>
                          <span className="font-mono text-xs tracking-wide truncate">{row.ticket_number}</span>
                          <span className={`truncate flex flex-col ${isMe ? "font-semibold text-primary" : ""}`}>
                            <span className="truncate">
                              {isMe ? row.display_name : maskName(row.display_name, row.rank)}
                              {isMe && <span className="text-xs text-primary ml-1">(You)</span>}
                            </span>
                            {row.submitted_at && (
                              <span className="text-[10px] text-muted-foreground font-normal" title={`Submitted ${new Date(row.submitted_at).toLocaleString()}`}>
                                {formatSubmitted(row.submitted_at)}
                              </span>
                            )}
                          </span>
                          <span className="text-right font-bold">{row.total_points}</span>
                          <span className="text-right text-sm font-semibold text-amber-600">{PRIZES[row.rank] || ""}</span>
                        </>
                      ) : (
                        <>
                          <span className={`truncate ${isMe ? "font-semibold text-primary" : ""}`}>
                            {isMe ? row.display_name : maskName(row.display_name, row.rank)}
                            {isMe && <span className="text-xs text-primary ml-1">(You)</span>}
                          </span>
                          <span className="text-center">{row.gws_played}</span>
                          <span className="text-right font-bold">{row.total_points}</span>
                          <span className="flex justify-center">
                            {row.eligible ? <Check className="h-4 w-4 text-emerald-500" /> : <span className="text-muted-foreground text-xs">—</span>}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {hasMore && (
                <div className="flex justify-center py-4">
                  <Button variant="outline" onClick={() => setPage((p) => p + 1)} className="min-h-[44px]">
                    Load More <ChevronDown className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              )}
              <p className="text-center text-xs text-muted-foreground py-2">
                Showing {Math.min(page * 50, total)} of {total} entries
              </p>
            </>
          )}
        </div>

        {tab === "gameweek" && (
          isMobile ? (
            <div className="mt-6">
              <Collapsible>
                <CollapsibleTrigger className="flex items-center justify-between w-full p-3 rounded-md bg-card border text-sm font-semibold min-h-[44px]">
                  Prize Structure <ChevronDown className="h-4 w-4" />
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 p-3 rounded-md bg-card border">
                  <PrizeTable />
                </CollapsibleContent>
              </Collapsible>
            </div>
          ) : (
            <div className="col-span-1">
              <div className="sticky top-24 p-4 rounded-lg border bg-card"><PrizeTable /></div>
            </div>
          )
        )}
      </div>
    </div>
  );
};

export default Leaderboard;
