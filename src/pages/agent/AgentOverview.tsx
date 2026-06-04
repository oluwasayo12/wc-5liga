import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgent } from "@/hooks/use-agent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Wallet, FileText, TrendingUp, Smartphone, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

const formatNGN = (n: number) => `₦${Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const maskPhone = (p?: string | null) => {
  if (!p) return "—";
  const digits = p.replace(/\D/g, "");
  if (digits.length < 7) return p;
  return `${digits.slice(0, 4)}***${digits.slice(-4)}`;
};

const AgentOverview = () => {
  const { data: agent } = useAgent();
  const agentId = agent?.id;

  const { data: pricing } = useQuery({
    queryKey: ["agent-pricing"],
    queryFn: async () => {
      const { data } = await supabase.from("agent_pricing").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
  });

  const { data: stats } = useQuery({
    queryKey: ["agent-overview", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const [todayEntries, devices] = await Promise.all([
        supabase.from("entries").select("id, created_at", { count: "exact" }).eq("agent_id", agentId!).gte("created_at", start.toISOString()),
        supabase.from("agent_devices").select("id, status").eq("agent_id", agentId!),
      ]);
      const entryCount = todayEntries.count ?? 0;
      const activeDevices = (devices.data || []).filter((d: { status: string }) => d.status === "active").length;
      return { entryCount, activeDevices };
    },
  });

  const { data: recentEntries = [] } = useQuery({
    queryKey: ["agent-recent-entries", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entries")
        .select("id, ticket_number, customer_phone, gameweek_id, total_points, created_at, gameweeks(league, gw_number, status)")
        .eq("agent_id", agentId!)
        .order("created_at", { ascending: false })
        .limit(10);
      return data || [];
    },
  });

  const entryCost = pricing?.entry_cost ?? 100;
  const revenue = (stats?.entryCount ?? 0) * entryCost;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Overview</h1>
        <p className="text-muted-foreground text-sm">Today's activity at a glance</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase">Wallet</CardTitle>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatNGN(agent?.wallet_balance ?? 0)}</p>
            <Button asChild size="sm" className="mt-2 w-full min-h-[40px]">
              <Link to="/agent/wallet">Top Up <ArrowRight className="h-3.5 w-3.5 ml-1" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase">Entries Today</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats?.entryCount ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">Tickets processed</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase">Collected Today</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatNGN(revenue)}</p>
            <p className="text-xs text-muted-foreground mt-1">Customer payments</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase">Active Devices</CardTitle>
              <Smartphone className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats?.activeDevices ?? 0}</p>
            <Button asChild variant="outline" size="sm" className="mt-2 w-full min-h-[40px]">
              <Link to="/agent/devices">Manage</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Entries</CardTitle>
        </CardHeader>
        <CardContent>
          {recentEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No entries processed yet</p>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                    <th className="px-2 py-2 font-medium">Ticket</th>
                    <th className="px-2 py-2 font-medium">Customer</th>
                    <th className="px-2 py-2 font-medium">League</th>
                    <th className="px-2 py-2 font-medium">GW</th>
                    <th className="px-2 py-2 font-medium text-right">Points</th>
                    <th className="px-2 py-2 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recentEntries.map((e: { id: string; ticket_number: string | null; customer_phone: string | null; total_points: number | null; created_at: string; gameweeks: { league: string; gw_number: number; status: string } | null }) => {
                    const scored = e.gameweeks?.status === "scored";
                    return (
                      <tr key={e.id}>
                        <td className="px-2 py-2 font-mono text-xs">{e.ticket_number || "—"}</td>
                        <td className="px-2 py-2 font-mono text-xs">{maskPhone(e.customer_phone)}</td>
                        <td className="px-2 py-2">{e.gameweeks?.league || "—"}</td>
                        <td className="px-2 py-2">GW{e.gameweeks?.gw_number ?? "—"}</td>
                        <td className="px-2 py-2 text-right">
                          {scored ? <Badge variant="secondary">{e.total_points ?? 0}</Badge> : <span className="text-muted-foreground text-xs">Pending</span>}
                        </td>
                        <td className="px-2 py-2 text-right text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AgentOverview;
