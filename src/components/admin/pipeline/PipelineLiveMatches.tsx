import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, X, Radio, RefreshCw, Trophy } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const SOURCES = ["api_football", "fbref", "sofascore", "whoscored", "opta_f22"] as const;
const SOURCE_LABEL: Record<(typeof SOURCES)[number], string> = {
  api_football: "API-Football",
  fbref: "FBref",
  sofascore: "Sofascore",
  whoscored: "WhoScored",
  opta_f22: "Opta F22",
};

interface Props {
  onForceCollect: (matchId: string) => void;
  onForceScore: (gameweekId: string) => void;
  isForcing: boolean;
}

interface LiveMatch {
  id: string;
  external_id: string | null;
  league: string;
  gameweek: number | null;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  last_updated: string;
}

interface OpenGameweek {
  id: string;
  league: string;
  gw_number: number;
  status: string;
}

const PipelineLiveMatches = ({ onForceCollect, onForceScore, isForcing }: Props) => {
  const { data: live = [], isLoading } = useQuery<LiveMatch[]>({
    queryKey: ["pipeline-live-matches"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matches")
        .select("id, external_id, league, gameweek, home_team, away_team, home_score, away_score, last_updated")
        .eq("status", "live")
        .order("last_updated", { ascending: false });
      if (error) throw error;
      return (data ?? []) as LiveMatch[];
    },
    refetchInterval: 30_000,
  });

  // For each live match — which sources have submitted raw stats in the last 30 min?
  const matchExternalIds = live.map((m) => m.external_id).filter(Boolean) as string[];
  const { data: sourceActivity = {} } = useQuery({
    queryKey: ["pipeline-live-sources", matchExternalIds.join(",")],
    queryFn: async () => {
      if (matchExternalIds.length === 0) return {};
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data } = await supabase
        .from("raw_player_stats")
        .select("match_id, source, collected_at, player_id")
        .in("match_id", matchExternalIds)
        .gte("collected_at", since);
      const byMatch: Record<string, { sources: Set<string>; players: Set<string>; lastAt: string | null }> = {};
      for (const r of data ?? []) {
        const k = r.match_id;
        if (!byMatch[k]) byMatch[k] = { sources: new Set(), players: new Set(), lastAt: null };
        byMatch[k].sources.add(r.source);
        if (r.player_id) byMatch[k].players.add(r.player_id);
        if (!byMatch[k].lastAt || r.collected_at > byMatch[k].lastAt) byMatch[k].lastAt = r.collected_at;
      }
      return Object.fromEntries(
        Object.entries(byMatch).map(([k, v]) => [k, { sources: [...v.sources], players: v.players.size, lastAt: v.lastAt }]),
      );
    },
    enabled: matchExternalIds.length > 0,
    refetchInterval: 30_000,
  });

  // Open gameweeks with deadline passed → eligible for emergency Force Score
  const { data: openGws = [] } = useQuery<OpenGameweek[]>({
    queryKey: ["pipeline-open-gameweeks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gameweeks")
        .select("id, league, gw_number, status")
        .in("status", ["open", "closed"])
        .order("gw_number", { ascending: false })
        .limit(6);
      if (error) throw error;
      return (data ?? []) as OpenGameweek[];
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Radio className="h-4 w-4 text-primary animate-pulse" />
          Live status
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading live matches…</p>
        ) : live.length === 0 ? (
          <p className="text-sm text-muted-foreground">No matches currently live.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {live.map((m) => {
              const ext = m.external_id ?? "";
              const activity = (sourceActivity as Record<string, { sources: string[]; players: number; lastAt: string | null }>)[ext];
              const lastAt = activity?.lastAt ?? m.last_updated;
              return (
                <div key={m.id} className="rounded-lg border p-3 space-y-2 bg-card">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">
                        {m.league} · GW{m.gameweek ?? "?"}
                      </div>
                      <div className="font-semibold truncate">
                        {m.home_team} {m.home_score ?? 0} – {m.away_score ?? 0} {m.away_team}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isForcing || !ext}
                      onClick={() => ext && onForceCollect(ext)}
                      className="shrink-0"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" /> Force collect
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {SOURCES.filter((s) => s !== "opta_f22" || activity?.sources.includes("opta_f22")).map((s) => {
                      const ok = activity?.sources.includes(s);
                      return (
                        <Badge
                          key={s}
                          variant={ok ? "default" : "outline"}
                          className={`gap-1 px-1.5 py-0 h-5 font-normal ${ok ? "" : "text-muted-foreground"}`}
                        >
                          {ok ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
                          {SOURCE_LABEL[s]}
                        </Badge>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{activity?.players ?? 0} player(s) collected</span>
                    <span>updated {formatDistanceToNow(new Date(lastAt), { addSuffix: true })}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {openGws.length > 0 && (
          <div className="border-t pt-3 space-y-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
              Force-score gameweek (emergency only)
            </h4>
            <div className="flex flex-wrap gap-2">
              {openGws.map((gw) => (
                <Button
                  key={gw.id}
                  size="sm"
                  variant="outline"
                  disabled={isForcing}
                  onClick={() => onForceScore(gw.id)}
                >
                  <Trophy className="h-3 w-3 mr-1" />
                  {gw.league} GW{gw.gw_number}
                  <Badge variant="secondary" className="ml-2 px-1 py-0 text-[10px] h-4 capitalize">
                    {gw.status}
                  </Badge>
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PipelineLiveMatches;
