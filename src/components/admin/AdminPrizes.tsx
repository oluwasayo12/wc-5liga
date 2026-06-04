import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { adminFetch } from "@/lib/admin-api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Trophy, CheckCircle2 } from "lucide-react";
import WcPrizesTab from "./WcPrizesTab";

const PRIZE_TABLE = [
  { range: "1st", prize: "₦100,000" },
  { range: "2nd", prize: "₦75,000" },
  { range: "3rd", prize: "₦50,000" },
  { range: "4th – 10th", prize: "₦10,000 each" },
  { range: "11th – 20th", prize: "₦5,000 airtime" },
  { range: "21st – 30th", prize: "₦1,000 airtime" },
];

const AdminPrizes = () => {
  const [gwId, setGwId] = useState<string>("");
  const queryClient = useQueryClient();

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["all-gameweeks-admin"],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("*").order("gw_number", { ascending: false });
      return data || [];
    },
  });

  const scoredGWs = gameweeks.filter((gw: any) => gw.status === "scored");

  const { data: prizeData, isLoading } = useQuery({
    queryKey: ["admin-prizes", gwId],
    queryFn: async () => {
      if (!gwId) return null;
      const res = await supabase.functions.invoke(`admin?action=prize-list&gameweek_id=${gwId}`, {});
      return res.data;
    },
    enabled: !!gwId,
  });

  const { data: history = [] } = useQuery({
    queryKey: ["admin-prize-history"],
    queryFn: async () => {
      const res = await supabase.functions.invoke("admin?action=prize-history", {});
      return res.data || [];
    },
  });

  const processAll = useMutation({
    mutationFn: () => adminFetch("process-prizes", { gameweek_id: gwId }),
    onSuccess: () => { toast.success("All prizes marked as paid"); queryClient.invalidateQueries({ queryKey: ["admin-prizes"] }); queryClient.invalidateQueries({ queryKey: ["admin-prize-history"] }); },
  });

  const markPaid = useMutation({
    mutationFn: (row: any) => adminFetch("mark-paid", { gameweek_id: gwId, entry_id: row.entry_id, user_id: row.user_id, rank: row.rank, prize_amount: row.prize_amount }),
    onSuccess: () => { toast.success("Marked as paid"); queryClient.invalidateQueries({ queryKey: ["admin-prizes"] }); queryClient.invalidateQueries({ queryKey: ["admin-prize-history"] }); },
  });

  const rows = prizeData?.rows || [];
  const totalAwarded = prizeData?.totalAwarded || 0;
  const totalPending = prizeData?.totalPending || 0;

  return (
    <div>
      <h1 className="text-xl font-bold mb-4">Prizes</h1>

      <Tabs defaultValue="process">
        <TabsList>
          <TabsTrigger value="process">Process Prizes</TabsTrigger>
          <TabsTrigger value="history">Prize History</TabsTrigger>
          <TabsTrigger value="structure">Prize Structure</TabsTrigger>
          <TabsTrigger value="wc">World Cup ★</TabsTrigger>
        </TabsList>

        <TabsContent value="process" className="mt-4">
          <div className="flex flex-wrap gap-3 mb-4 items-end">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Scored Gameweek</label>
              <Select value={gwId} onValueChange={setGwId}>
                <SelectTrigger className="w-[220px]"><SelectValue placeholder="Select GW" /></SelectTrigger>
                <SelectContent>
                  {scoredGWs.map((gw: any) => (
                    <SelectItem key={gw.id} value={gw.id}>GW{gw.gw_number} — {gw.league}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {gwId && rows.length > 0 && (
              <Button onClick={() => processAll.mutate()} disabled={processAll.isPending}>
                <CheckCircle2 className="h-4 w-4 mr-1" /> Process All Prizes
              </Button>
            )}
          </div>

          {gwId && (
            <div className="flex gap-4 mb-4 text-sm">
              <span className="font-medium text-green-600">₦{totalAwarded.toLocaleString()} awarded</span>
              <span className="text-muted-foreground">·</span>
              <span className="font-medium text-amber-600">₦{totalPending.toLocaleString()} pending</span>
            </div>
          )}

          {!gwId ? (
            <div className="border rounded-lg p-8 text-center text-muted-foreground">Select a scored gameweek to manage prizes</div>
          ) : isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Loading…</div>
          ) : rows.length === 0 ? (
            <div className="border rounded-lg p-8 text-center text-muted-foreground">No ranked entries for this gameweek</div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left px-3 py-2 font-medium">Rank</th>
                      <th className="text-left px-3 py-2 font-medium">Ticket</th>
                      <th className="text-left px-3 py-2 font-medium">Manager</th>
                      <th className="text-right px-3 py-2 font-medium">Score</th>
                      <th className="text-right px-3 py-2 font-medium">Prize</th>
                      <th className="text-left px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r: any) => (
                      <tr key={r.entry_id} className="hover:bg-muted/30">
                        <td className="px-3 py-2 font-bold">
                          {r.rank <= 3 && <Trophy className="h-3.5 w-3.5 inline mr-1 text-amber-500" />}
                          #{r.rank}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{r.ticket_number || "—"}</td>
                        <td className="px-3 py-2">{r.display_name}</td>
                        <td className="px-3 py-2 text-right font-bold">{r.total_points}</td>
                        <td className="px-3 py-2 text-right font-semibold">₦{r.prize_amount.toLocaleString()}</td>
                        <td className="px-3 py-2">
                          <Badge variant={r.payment_status === "paid" ? "default" : "secondary"}>
                            {r.payment_status === "paid" ? "Paid" : "Pending"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          {r.payment_status !== "paid" && (
                            <Button size="sm" variant="outline" onClick={() => markPaid.mutate(r)} disabled={markPaid.isPending}>
                              Mark Paid
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          {history.length === 0 ? (
            <div className="border rounded-lg p-8 text-center text-muted-foreground">No prize history yet</div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left px-3 py-2 font-medium">GW</th>
                      <th className="text-left px-3 py-2 font-medium">League</th>
                      <th className="text-right px-3 py-2 font-medium">Rank</th>
                      <th className="text-right px-3 py-2 font-medium">Amount</th>
                      <th className="text-left px-3 py-2 font-medium">Status</th>
                      <th className="text-left px-3 py-2 font-medium">Paid At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {history.map((h: any) => (
                      <tr key={h.id} className="hover:bg-muted/30">
                        <td className="px-3 py-2">GW{h.gw_number}</td>
                        <td className="px-3 py-2">{h.league}</td>
                        <td className="px-3 py-2 text-right">#{h.rank}</td>
                        <td className="px-3 py-2 text-right font-semibold">₦{Number(h.prize_amount).toLocaleString()}</td>
                        <td className="px-3 py-2"><Badge variant={h.payment_status === "paid" ? "default" : "secondary"}>{h.payment_status}</Badge></td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{h.paid_at ? new Date(h.paid_at).toLocaleString() : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="structure" className="mt-4">
          <div className="max-w-md">
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-muted/50"><th className="text-left px-4 py-3 font-medium">Position</th><th className="text-right px-4 py-3 font-medium">Prize</th></tr></thead>
                <tbody className="divide-y">
                  {PRIZE_TABLE.map((row) => (
                    <tr key={row.range} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">{row.range}</td>
                      <td className="px-4 py-3 text-right font-semibold">{row.prize}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 p-4 rounded-lg bg-card border">
              <h3 className="font-semibold text-sm mb-1">Total Prize Pool per Gameweek</h3>
              <p className="text-2xl font-bold text-primary">₦335,000</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="wc" className="mt-4">
          <WcPrizesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default AdminPrizes;
