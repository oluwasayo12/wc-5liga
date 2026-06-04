import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, MapPin, TrendingUp, Wallet as WalletIcon, AlertCircle } from "lucide-react";
import { formatNGN, downloadCsv } from "@/lib/admin-agents-types";
import { NIGERIAN_STATES } from "@/lib/nigeria-states";

interface Gameweek {
  id: string;
  league: string;
  gw_number: number;
  status: string;
}
interface StateRow {
  state: string;
  agents_total: number;
  agents_active: number;
  active_devices: number;
  entries: number;
  revenue: number;
  avg_per_agent: number;
}
interface StatePerfData {
  rows: StateRow[];
  totals: { entries: number; revenue: number; agents_active: number; active_devices: number };
  entry_cost: number;
  states_with_activity: number;
}

type Metric = "entries" | "revenue";

const StatePerformance = () => {
  const [gwId, setGwId] = useState<string>("");
  const [metric, setMetric] = useState<Metric>("entries");

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["admin-state-perf-gws"],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("id, league, gw_number, status").order("gw_number", { ascending: false });
      return (data || []) as Gameweek[];
    },
  });

  // Default: most-recent active GW (open or closed), else most-recent overall
  useEffect(() => {
    if (gwId || gameweeks.length === 0) return;
    const active = gameweeks.find((g) => g.status === "open" || g.status === "closed");
    setGwId(active?.id ?? gameweeks[0].id);
  }, [gameweeks, gwId]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-state-performance", gwId],
    enabled: !!gwId,
    queryFn: async () => (await adminFetch(`state-performance&gameweek_id=${gwId}`)) as StatePerfData,
  });

  const rows = data?.rows ?? [];
  const totals = data?.totals;
  const activeGw = gameweeks.find((g) => g.id === gwId);

  // Sort rows by selected metric for the bar chart, but always show all states
  const sortedForChart = useMemo(() => {
    return [...rows].sort((a, b) => (b[metric] as number) - (a[metric] as number));
  }, [rows, metric]);

  const max = sortedForChart[0]?.[metric] as number | undefined;
  const safeMax = max && max > 0 ? max : 1;

  // Coverage: states that have at least one active agent
  const coveredStates = rows.filter((r) => r.agents_active > 0).length;
  const totalStates = NIGERIAN_STATES.length;
  const gapStates = NIGERIAN_STATES.filter(
    (s) => !rows.some((r) => r.state === s && r.agents_active > 0),
  );

  const exportCsv = () => {
    const header = ["State", "Agents (active)", "Agents (total)", "Active devices", "Entries", "Revenue (₦)", "Avg entries / active agent"];
    const csvRows = rows.map((r) => [
      r.state, String(r.agents_active), String(r.agents_total), String(r.active_devices),
      String(r.entries), String(r.revenue), String(r.avg_per_agent),
    ]);
    const tag = activeGw ? `${activeGw.league}-GW${activeGw.gw_number}` : "all";
    downloadCsv(`5liga-state-performance-${tag}.csv`, [header, ...csvRows]);
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-1.5"><MapPin className="h-4 w-4" /> Regional performance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <Select value={gwId} onValueChange={setGwId}>
              <SelectTrigger className="h-9 sm:w-72"><SelectValue placeholder="Gameweek" /></SelectTrigger>
              <SelectContent>
                {gameweeks.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.league} GW{g.gw_number} {g.status === "scored" ? "· Final" : g.status === "closed" ? "· Live" : "· Open"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Tabs value={metric} onValueChange={(v) => setMetric(v as Metric)} className="sm:ml-auto">
              <TabsList className="h-9">
                <TabsTrigger value="entries" className="text-xs"><TrendingUp className="h-3.5 w-3.5 mr-1" /> Entries</TabsTrigger>
                <TabsTrigger value="revenue" className="text-xs"><WalletIcon className="h-3.5 w-3.5 mr-1" /> Revenue</TabsTrigger>
              </TabsList>
            </Tabs>

            <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0} className="h-9">
              <Download className="h-4 w-4 mr-1" /> CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Summary strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground">States with activity</div>
            <p className="text-2xl font-bold">{data?.states_with_activity ?? 0} <span className="text-sm text-muted-foreground font-normal">/ {totalStates}</span></p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground">Total entries</div>
            <p className="text-2xl font-bold">{(totals?.entries ?? 0).toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground">Total revenue</div>
            <p className="text-2xl font-bold">{formatNGN(totals?.revenue ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className={gapStates.length > 0 ? "border-amber-200 bg-amber-50/40 dark:bg-amber-950/10" : ""}>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5" /> Coverage gaps
            </div>
            <p className={`text-2xl font-bold ${gapStates.length > 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>
              {gapStates.length} <span className="text-sm text-muted-foreground font-normal">states</span>
            </p>
            <p className="text-[11px] text-muted-foreground">{coveredStates} covered</p>
          </CardContent>
        </Card>
      </div>

      {/* Bar chart */}
      {isLoading ? (
        <p className="text-sm text-muted-foreground py-6">Loading regional data…</p>
      ) : rows.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No data for this gameweek</CardContent></Card>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {metric === "entries" ? "Entries by state" : "Revenue by state"} — ranked
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5">
              {sortedForChart.map((r) => {
                const value = r[metric] as number;
                const pct = (value / safeMax) * 100;
                const display = metric === "revenue" ? formatNGN(value) : value.toLocaleString();
                const noActivity = r.entries === 0;
                return (
                  <div key={r.state} className="grid grid-cols-[120px_1fr_auto] items-center gap-3 text-sm">
                    <div className="truncate font-medium">{r.state}</div>
                    <div className="relative h-6 bg-muted/50 rounded overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 ${noActivity ? "bg-muted-foreground/20" : "bg-primary"} transition-all`}
                        style={{ width: `${Math.max(pct, value > 0 ? 2 : 0)}%` }}
                      />
                      <div className="absolute inset-0 flex items-center px-2 text-[11px] text-muted-foreground">
                        {r.agents_active}/{r.agents_total} agents · {r.active_devices} devices · avg {r.avg_per_agent}/agent
                      </div>
                    </div>
                    <div className="text-right font-semibold tabular-nums w-24">{display}</div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Coverage gaps */}
      {gapStates.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/30 dark:bg-amber-950/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <AlertCircle className="h-4 w-4" /> Regional gaps — no active agent
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5">
              {gapStates.map((s) => (
                <span key={s} className="text-xs px-2 py-1 rounded-md bg-background border border-amber-200">
                  {s}
                </span>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              These {gapStates.length} states have no active agents. Consider targeted recruitment.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default StatePerformance;
