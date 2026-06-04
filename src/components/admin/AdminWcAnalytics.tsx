import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

const AdminWcAnalytics = () => {
  const { data: entries = [] } = useQuery({
    queryKey: ["admin-wc-analytics-entries"],
    queryFn: async () => {
      const { data } = await supabase
        .from("entries")
        .select("id, user_id, gameweek_id, players, match_day_date")
        .not("round_type", "is", null);
      return data || [];
    },
  });

  const { data: gws = [] } = useQuery({
    queryKey: ["admin-wc-analytics-gws"],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("id, gw_number, match_day_date").eq("is_wc", true);
      return data || [];
    },
  });

  const perMd = (() => {
    const byGw = new Map<string, number>();
    entries.forEach((e: any) => byGw.set(e.gameweek_id, (byGw.get(e.gameweek_id) || 0) + 1));
    return gws
      .map((g: any) => ({ name: `MD${g.gw_number}`, entries: byGw.get(g.id) || 0 }))
      .sort((a, b) => parseInt(a.name.slice(2)) - parseInt(b.name.slice(2)));
  })();

  const nationPopularity = (() => {
    const counts = new Map<string, number>();
    entries.forEach((e: any) => {
      const players = Array.isArray(e.players) ? e.players : [];
      const seen = new Set<string>();
      players.forEach((p: any) => {
        const nat = p.nationality;
        if (nat && !seen.has(nat)) {
          seen.add(nat);
          counts.set(nat, (counts.get(nat) || 0) + 1);
        }
      });
    });
    return Array.from(counts.entries())
      .map(([nation, count]) => ({ nation, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  })();

  const uniqueSubs = new Set(entries.map((e: any) => e.user_id)).size;
  const avgPerSub = uniqueSubs ? (entries.length / uniqueSubs).toFixed(1) : "0";

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">WC Analytics</h1>

      <Card>
        <CardHeader><CardTitle className="text-sm">Entries per Match Day</CardTitle></CardHeader>
        <CardContent>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perMd}>
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="entries" fill="#E6A800" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">Avg entries per WC subscriber</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{avgPerSub}</p>
            <p className="text-xs text-muted-foreground mt-1">{entries.length} entries · {uniqueSubs} subscribers</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Top Nations (by unique entry picks)</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-1 max-h-80 overflow-y-auto">
              {nationPopularity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No data yet</p>
              ) : nationPopularity.map((n) => (
                <div key={n.nation} className="flex justify-between text-sm">
                  <span>{n.nation}</span>
                  <span className="font-semibold">{n.count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default AdminWcAnalytics;
