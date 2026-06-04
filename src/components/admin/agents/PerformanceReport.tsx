import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Download } from "lucide-react";
import { NIGERIAN_STATES } from "@/lib/nigeria-states";
import { type AgentPerformanceRow, formatNGN, statusBadgeClass, downloadCsv } from "@/lib/admin-agents-types";

interface Gameweek {
  id: string;
  league: string;
  gw_number: number;
  status: string;
}

const PerformanceReport = ({ onSelectAgent }: { onSelectAgent: (id: string) => void }) => {
  const [gwId, setGwId] = useState<string>("");
  const [stateFilter, setStateFilter] = useState<string>("all");

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["admin-perf-gws"],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("id, league, gw_number, status").order("gw_number", { ascending: false });
      return (data || []) as Gameweek[];
    },
  });

  // Default to the most recent GW
  useEffect(() => {
    if (!gwId && gameweeks.length > 0) setGwId(gameweeks[0].id);
  }, [gameweeks, gwId]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-agent-performance", gwId, stateFilter],
    enabled: !!gwId,
    queryFn: async () => {
      const params: string[] = [];
      if (gwId) params.push(`gameweek_id=${gwId}`);
      if (stateFilter !== "all") params.push(`state=${encodeURIComponent(stateFilter)}`);
      const qs = params.length ? `&${params.join("&")}` : "";
      return (await adminFetch(`agent-performance${qs}`)) as { rows: AgentPerformanceRow[]; entry_cost: number };
    },
  });

  const rows = data?.rows ?? [];
  const activeGw = gameweeks.find((g) => g.id === gwId);

  const exportCsv = () => {
    const header = ["Agent code", "Business name", "State", "Status", "Entries", "Revenue (₦)", "Active devices", "Avg per device", "Top score"];
    const csvRows = rows.map((r) => [
      r.agent_code || "",
      r.business_name,
      r.state || "",
      r.status,
      String(r.entries),
      String(r.revenue),
      String(r.active_devices),
      String(r.avg_per_device),
      String(r.top_score),
    ]);
    const tag = activeGw ? `${activeGw.league}-GW${activeGw.gw_number}` : "all";
    downloadCsv(`5liga-agent-performance-${tag}.csv`, [header, ...csvRows]);
  };

  const totals = rows.reduce(
    (acc, r) => ({ entries: acc.entries + r.entries, revenue: acc.revenue + r.revenue }),
    { entries: 0, revenue: 0 },
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Select value={gwId} onValueChange={setGwId}>
              <SelectTrigger className="h-9"><SelectValue placeholder="Gameweek" /></SelectTrigger>
              <SelectContent>
                {gameweeks.map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.league} GW{g.gw_number} {g.status === "scored" ? "· Final" : g.status === "closed" ? "· Live" : "· Open"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All states</SelectItem>
                {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0} className="h-9">
              <Download className="h-4 w-4 mr-1" /> Download CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="rounded-md border bg-muted/30 px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
        <span><strong>{rows.length}</strong> agents</span>
        <span>Total entries this filter: <strong>{totals.entries.toLocaleString()}</strong></span>
        <span>Total revenue: <strong>{formatNGN(totals.revenue)}</strong></span>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground py-6">Loading…</p>
      ) : rows.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No data for this filter</CardContent></Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm min-w-[800px]">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-medium">Agent</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium text-center">Status</th>
                  <th className="px-3 py-2 font-medium text-right">Entries</th>
                  <th className="px-3 py-2 font-medium text-right">Revenue</th>
                  <th className="px-3 py-2 font-medium text-right">Devices</th>
                  <th className="px-3 py-2 font-medium text-right">Avg/dev</th>
                  <th className="px-3 py-2 font-medium text-right">Top score</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.agent_id} className="hover:bg-muted/40 cursor-pointer" onClick={() => onSelectAgent(r.agent_id)}>
                    <td className="px-3 py-2.5">
                      <div>{r.business_name}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">{r.agent_code || "—"}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{r.state || "—"}</td>
                    <td className="px-3 py-2.5 text-center"><Badge variant="outline" className={`capitalize text-[10px] ${statusBadgeClass(r.status)}`}>{r.status}</Badge></td>
                    <td className="px-3 py-2.5 text-right font-semibold">{r.entries}</td>
                    <td className="px-3 py-2.5 text-right">{formatNGN(r.revenue)}</td>
                    <td className="px-3 py-2.5 text-right">{r.active_devices}</td>
                    <td className="px-3 py-2.5 text-right">{r.avg_per_device}</td>
                    <td className="px-3 py-2.5 text-right">{r.top_score || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default PerformanceReport;
