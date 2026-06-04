import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const TOURNAMENT_PRIZES = [
  { rank: 1, amount: 2000000, label: "Tournament Champion" },
  { rank: 2, amount: 1000000, label: "Runner Up" },
  { rank: 3, amount: 500000, label: "3rd Place" },
];

const WcPrizesTab = () => {
  const { data: matchdays = [] } = useQuery({
    queryKey: ["wc-prizes-mds"],
    queryFn: async () => {
      const { data: gws } = await supabase
        .from("gameweeks")
        .select("id, gw_number, match_day_date, status")
        .eq("is_wc", true)
        .order("gw_number");
      const ids = (gws || []).map((g: any) => g.id);
      if (!ids.length) return [];
      const [{ data: cfgs }, { data: ents }] = await Promise.all([
        supabase.from("wc_match_day_config").select("gameweek_id, prize_pool, match_day_label").in("gameweek_id", ids),
        supabase.from("entries").select("gameweek_id").in("gameweek_id", ids),
      ]);
      const cfgByGw = new Map((cfgs || []).map((c: any) => [c.gameweek_id, c]));
      const countByGw = new Map<string, number>();
      (ents || []).forEach((e: any) => countByGw.set(e.gameweek_id, (countByGw.get(e.gameweek_id) || 0) + 1));
      return (gws || []).map((g: any) => ({
        ...g,
        prize_pool: cfgByGw.get(g.id)?.prize_pool ?? 500000,
        label: cfgByGw.get(g.id)?.match_day_label || `MD${g.gw_number}`,
        entry_count: countByGw.get(g.id) || 0,
      }));
    },
  });

  const { data: standings = [] } = useQuery({
    queryKey: ["wc-tournament-standings"],
    queryFn: async () => {
      const { data } = await supabase
        .from("wc_tournament_standings")
        .select("*")
        .order("total_points", { ascending: false })
        .limit(50);
      return data || [];
    },
  });

  const finalScored = matchdays.some((m: any) => m.status === "scored");
  const finalDone = matchdays.find((m: any) => m.status === "scored" && matchdays.indexOf(m) === matchdays.length - 1);

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-semibold mb-2">Daily Match Day Prizes</h3>
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-3 py-2 font-medium">MD</th>
                <th className="text-left px-3 py-2 font-medium">Date</th>
                <th className="text-left px-3 py-2 font-medium">Label</th>
                <th className="text-right px-3 py-2 font-medium">Entries</th>
                <th className="text-right px-3 py-2 font-medium">Prize Pool</th>
                <th className="text-left px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {matchdays.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No match days yet</td></tr>
              ) : matchdays.map((m: any) => (
                <tr key={m.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-medium">MD{m.gw_number}</td>
                  <td className="px-3 py-2 text-muted-foreground">{m.match_day_date || "—"}</td>
                  <td className="px-3 py-2">{m.label}</td>
                  <td className="px-3 py-2 text-right">{m.entry_count}</td>
                  <td className="px-3 py-2 text-right font-semibold">₦{Number(m.prize_pool).toLocaleString()}</td>
                  <td className="px-3 py-2"><Badge variant={m.status === "scored" ? "default" : "outline"}>{m.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold">Tournament Standings (Top 50)</h3>
          <Button
            size="sm"
            disabled={!finalDone}
            onClick={() => toast.info("Tournament prize processing — to be triggered after Final scoring")}
          >
            Process Tournament Prizes
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-3 mb-3">
          {TOURNAMENT_PRIZES.map((p) => (
            <div key={p.rank} className="border rounded-lg p-3">
              <p className="text-xs text-muted-foreground">{p.label}</p>
              <p className="text-lg font-bold">₦{p.amount.toLocaleString()}</p>
            </div>
          ))}
        </div>
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-3 py-2 font-medium">Rank</th>
                <th className="text-left px-3 py-2 font-medium">User</th>
                <th className="text-right px-3 py-2 font-medium">Total</th>
                <th className="text-right px-3 py-2 font-medium">MDs played</th>
                <th className="text-right px-3 py-2 font-medium">Best MD</th>
                <th className="text-right px-3 py-2 font-medium">Knockout</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {standings.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No standings yet</td></tr>
              ) : standings.map((s: any, i: number) => (
                <tr key={s.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-bold">#{i + 1}</td>
                  <td className="px-3 py-2 font-mono text-xs">{s.user_id?.slice(0, 8)}…</td>
                  <td className="px-3 py-2 text-right font-bold">{s.total_points}</td>
                  <td className="px-3 py-2 text-right">{s.match_days_played}</td>
                  <td className="px-3 py-2 text-right">{s.best_match_day_score}</td>
                  <td className="px-3 py-2 text-right">{s.knockout_points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!finalScored && (
          <p className="text-xs text-muted-foreground mt-2">Tournament prizes unlock after the Final match day is scored.</p>
        )}
      </section>
    </div>
  );
};

export default WcPrizesTab;
