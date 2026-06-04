import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, CheckCircle2, Clock, Server, AlertTriangle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const SOURCES = ["api_football", "fbref", "sofascore", "whoscored", "opta_f22"] as const;
type Src = (typeof SOURCES)[number];

const SOURCE_LABEL: Record<Src, string> = {
  api_football: "API-Football",
  fbref: "FBref",
  sofascore: "Sofascore",
  whoscored: "WhoScored",
  opta_f22: "Opta F22",
};

interface SourceMetric {
  source: Src;
  lastSuccessAt: string | null;
  successRate7d: number; // 0..1
  avgDurationMs: number | null;
  attempts7d: number;
}

interface ApiUsage {
  request_count: number;
  rate_limited_count: number;
  usage_date: string;
}

const PipelineSourceHealth = () => {
  const { data: metrics = [] } = useQuery<SourceMetric[]>({
    queryKey: ["pipeline-source-health"],
    queryFn: async () => {
      const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
      const { data } = await supabase
        .from("pipeline_runs")
        .select("status, sources_attempted, sources_succeeded, duration_ms, completed_at")
        .gte("started_at", since)
        .order("started_at", { ascending: false })
        .limit(2000);

      const acc: Record<Src, { att: number; ok: number; durSum: number; durN: number; lastOk: string | null }> = {
        api_football: { att: 0, ok: 0, durSum: 0, durN: 0, lastOk: null },
        fbref: { att: 0, ok: 0, durSum: 0, durN: 0, lastOk: null },
        sofascore: { att: 0, ok: 0, durSum: 0, durN: 0, lastOk: null },
        whoscored: { att: 0, ok: 0, durSum: 0, durN: 0, lastOk: null },
        opta_f22: { att: 0, ok: 0, durSum: 0, durN: 0, lastOk: null },
      };

      for (const r of data ?? []) {
        const att = (Array.isArray(r.sources_attempted) ? r.sources_attempted : []) as string[];
        const ok = (Array.isArray(r.sources_succeeded) ? r.sources_succeeded : []) as string[];
        for (const s of att) {
          if (!(s in acc)) continue;
          const k = s as Src;
          acc[k].att += 1;
          if (typeof r.duration_ms === "number") {
            acc[k].durSum += r.duration_ms;
            acc[k].durN += 1;
          }
        }
        for (const s of ok) {
          if (!(s in acc)) continue;
          const k = s as Src;
          acc[k].ok += 1;
          if (r.completed_at && (!acc[k].lastOk || r.completed_at > acc[k].lastOk!)) {
            acc[k].lastOk = r.completed_at;
          }
        }
      }

      return SOURCES.map<SourceMetric>((s) => ({
        source: s,
        lastSuccessAt: acc[s].lastOk,
        successRate7d: acc[s].att === 0 ? 0 : acc[s].ok / acc[s].att,
        avgDurationMs: acc[s].durN === 0 ? null : Math.round(acc[s].durSum / acc[s].durN),
        attempts7d: acc[s].att,
      }));
    },
    refetchInterval: 60_000,
  });

  const { data: apiUsage } = useQuery<ApiUsage | null>({
    queryKey: ["pipeline-api-football-usage-today"],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await supabase
        .from("api_usage_daily")
        .select("request_count, rate_limited_count, usage_date")
        .eq("source", "api_football")
        .eq("usage_date", today)
        .maybeSingle();
      return (data as ApiUsage) ?? null;
    },
    refetchInterval: 60_000,
  });

  // API-Football free tier ≈ 100/day, pro ≈ 500/day. Show conservative remaining.
  const apiLimit = 500;
  const apiUsed = apiUsage?.request_count ?? 0;
  const apiRemaining = Math.max(apiLimit - apiUsed, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Server className="h-4 w-4 text-primary" />
          Source health (last 7 days)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
          {metrics.map((m) => {
            const pct = Math.round(m.successRate7d * 100);
            const hue = pct >= 90 ? "text-emerald-600" : pct >= 60 ? "text-amber-600" : "text-destructive";
            return (
              <div key={m.source} className="rounded-lg border p-3 bg-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{SOURCE_LABEL[m.source]}</span>
                  {m.attempts7d === 0 ? (
                    <Badge variant="outline" className="text-xs">No runs</Badge>
                  ) : pct >= 90 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className={`h-4 w-4 ${hue}`} />
                  )}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className={`text-2xl font-bold tabular-nums ${hue}`}>{pct}%</span>
                  <span className="text-xs text-muted-foreground">success</span>
                </div>
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Last OK:{" "}
                    {m.lastSuccessAt
                      ? formatDistanceToNow(new Date(m.lastSuccessAt), { addSuffix: true })
                      : "never"}
                  </div>
                  <div className="flex items-center gap-1">
                    <Activity className="h-3 w-3" />
                    Avg: {m.avgDurationMs != null ? `${(m.avgDurationMs / 1000).toFixed(1)}s` : "—"} ·{" "}
                    {m.attempts7d} attempt(s)
                  </div>
                  {m.source === "api_football" && (
                    <div className="pt-1 border-t mt-1">
                      Credits today:{" "}
                      <span className={apiRemaining < 50 ? "text-destructive font-semibold" : "font-medium"}>
                        {apiRemaining}
                      </span>{" "}
                      / {apiLimit} remaining
                      {apiUsage && apiUsage.rate_limited_count > 0 && (
                        <span className="block text-destructive">
                          ⚠ {apiUsage.rate_limited_count} rate-limit hit(s) today
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};

export default PipelineSourceHealth;
