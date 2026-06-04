import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgent } from "@/hooks/use-agent";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy, Medal, Award, Store, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { prizeForRank, formatNGN } from "@/lib/prizes";

interface LeaderboardRow {
  rank: number;
  ticket_number?: string;
  user_id: string;
  display_name: string;
  total_points: number;
  submitted_at?: string;
}

interface Gameweek {
  id: string;
  league: string;
  gw_number: number;
  status: string;
}

const RankBadge = ({ rank }: { rank: number }) => {
  if (rank === 1) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-100 text-amber-700"><Trophy className="h-4 w-4" /></span>;
  if (rank === 2) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-500"><Medal className="h-4 w-4" /></span>;
  if (rank === 3) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-100 text-orange-600"><Award className="h-4 w-4" /></span>;
  return <span className="w-7 text-center text-sm font-medium text-muted-foreground">#{rank}</span>;
};

const maskName = (name: string, rank: number) => {
  if (rank <= 10) return name;
  if (name.length <= 3) return name[0] + "***";
  return name.slice(0, 3) + "***";
};

const AgentLeaderboard = () => {
  const { data: agent } = useAgent();
  const agentId = agent?.id;

  const [league, setLeague] = useState<"EPL" | "La Liga">("EPL");
  const [selectedGwId, setSelectedGwId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  // Gameweeks
  const { data: gameweeks = [] } = useQuery({
    queryKey: ["agent-lb-gws", league],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("id, league, gw_number, status").eq("league", league).order("gw_number", { ascending: false });
      return (data || []) as Gameweek[];
    },
  });

  useEffect(() => { setSelectedGwId(null); setPage(1); }, [league]);
  const activeGwId = selectedGwId || gameweeks[0]?.id || null;
  const activeGw = gameweeks.find((g) => g.id === activeGwId) ?? null;

  // Leaderboard data via existing edge function
  const { data: lbData, isLoading } = useQuery({
    queryKey: ["agent-lb-data", league, activeGwId, page],
    enabled: !!activeGwId,
    queryFn: async () => {
      const params = new URLSearchParams({ type: "gameweek", league, page: String(page), gameweek_id: activeGwId! });
      const res = await supabase.functions.invoke(`leaderboard?${params.toString()}`, {});
      if (res.error) throw res.error;
      return res.data as { rows: LeaderboardRow[]; total: number };
    },
  });

  // This agent's tickets for the active GW (used to highlight rows)
  const { data: shopTickets } = useQuery({
    queryKey: ["agent-lb-tickets", agentId, activeGwId],
    enabled: !!agentId && !!activeGwId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entries")
        .select("ticket_number, total_points, rank, customer_phone")
        .eq("agent_id", agentId!)
        .eq("gameweek_id", activeGwId!);
      return data || [];
    },
  });

  const shopTicketSet = useMemo(() => new Set((shopTickets || []).map((t) => t.ticket_number).filter(Boolean) as string[]), [shopTickets]);

  const summary = useMemo(() => {
    const list = shopTickets || [];
    const total = list.length;
    const ranked = list.filter((e) => e.rank != null);
    const bestRank = ranked.length ? Math.min(...ranked.map((e) => e.rank as number)) : null;
    const winners = list.filter((e) => e.rank && e.rank <= 30).length;
    return { total, bestRank, winners };
  }, [shopTickets]);

  const rows = lbData?.rows ?? [];
  const total = lbData?.total ?? 0;
  const hasMore = page * 50 < total;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Leaderboard</h1>
        <p className="text-muted-foreground text-sm">Public leaderboard with your shop's tickets highlighted</p>
      </div>

      {/* League toggle */}
      <div className="flex gap-1 p-1 rounded-md bg-muted max-w-xs">
        {(["EPL", "La Liga"] as const).map((l) => (
          <button key={l} onClick={() => setLeague(l)}
            className={cn("flex-1 text-sm font-medium py-2.5 min-h-[44px] rounded-md transition-colors",
              league === l ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {l}
          </button>
        ))}
      </div>

      {/* GW selector */}
      <div className="flex items-center gap-3 flex-wrap">
        <Select value={activeGwId ?? ""} onValueChange={(v) => { setSelectedGwId(v); setPage(1); }}>
          <SelectTrigger className="w-[220px] h-11"><SelectValue placeholder="Select Gameweek" /></SelectTrigger>
          <SelectContent>
            {gameweeks.map((gw) => (
              <SelectItem key={gw.id} value={gw.id}>
                GW{gw.gw_number} — {gw.status === "scored" ? "Final" : gw.status === "closed" ? "Live" : "Open"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {activeGw?.status === "scored" && <Badge variant="secondary">Final</Badge>}
        {activeGw?.status === "closed" && <Badge className="bg-emerald-500 hover:bg-emerald-500">Live</Badge>}
      </div>

      {/* Summary strip */}
      <div className="rounded-md border bg-primary/5 px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
        <span className="flex items-center gap-1.5"><Store className="h-3.5 w-3.5 text-primary" /> Your shop has <strong>{summary.total}</strong> entries this GW</span>
        <span>Best rank: <strong>{summary.bestRank ? `#${summary.bestRank}` : "—"}</strong></span>
        <span>Prize winners: <strong className="text-primary">{summary.winners}</strong></span>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="pt-4">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-11 rounded-md" />)}</div>
          ) : rows.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p className="font-medium">No entries yet</p>
              <p className="text-sm">Leaderboard will populate once entries come in.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-2 px-2 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider border-b"
                style={{ gridTemplateColumns: "50px 1.2fr 1fr 70px 90px" }}>
                <span>Rank</span><span>Ticket</span><span>Manager</span><span className="text-right">Score</span><span className="text-right">Prize</span>
              </div>
              <div className="divide-y">
                {rows.map((row) => {
                  const isShop = row.ticket_number ? shopTicketSet.has(row.ticket_number) : false;
                  const prize = prizeForRank(row.rank);
                  return (
                    <div key={`${row.rank}-${row.ticket_number}`}
                      className={cn("grid gap-2 px-2 py-3 items-center text-sm", isShop ? "bg-sky-50 hover:bg-sky-100" : "hover:bg-muted/30")}
                      style={{ gridTemplateColumns: "50px 1.2fr 1fr 70px 90px" }}>
                      <div><RankBadge rank={row.rank} /></div>
                      <span className="font-mono text-xs tracking-wide truncate flex items-center gap-1.5">
                        {row.ticket_number}
                        {isShop && <Badge className="text-[10px] py-0 px-1.5 bg-sky-500 hover:bg-sky-500"><Store className="h-2.5 w-2.5 mr-0.5" />Your shop</Badge>}
                      </span>
                      <span className="truncate text-xs">{maskName(row.display_name, row.rank)}</span>
                      <span className="text-right font-bold">{row.total_points}</span>
                      <span className="text-right text-xs font-semibold text-amber-600">{prize > 0 ? formatNGN(prize) : ""}</span>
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
        </CardContent>
      </Card>
    </div>
  );
};

export default AgentLeaderboard;
