import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Trophy, Printer } from "lucide-react";
import { prizeForRank, formatNGN, maskPhone } from "@/lib/prizes";

const STORAGE_KEY = "5liga.agent.acked_scored_gws";

const getAcked = (): string[] => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; }
};
const ack = (gwId: string) => {
  const set = new Set(getAcked()); set.add(gwId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
};

interface ResultsRow {
  id: string;
  ticket_number: string | null;
  customer_phone: string | null;
  total_points: number | null;
  rank: number | null;
}

export const AgentResultsModal = ({ agentId, businessName }: { agentId: string; businessName: string }) => {
  const [openGw, setOpenGw] = useState<{ id: string; league: string; gw_number: number } | null>(null);

  // Find scored gameweeks where this agent had entries that haven't been acknowledged
  const { data: pending } = useQuery({
    queryKey: ["agent-pending-results", agentId],
    enabled: !!agentId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: rows } = await supabase
        .from("entries")
        .select("gameweek_id, gameweeks!inner(id, league, gw_number, status)")
        .eq("agent_id", agentId)
        .eq("gameweeks.status", "scored")
        .limit(500);
      const acked = new Set(getAcked());
      const seen = new Map<string, { id: string; league: string; gw_number: number }>();
      for (const r of rows || []) {
        const gw = (r as { gameweeks: { id: string; league: string; gw_number: number } }).gameweeks;
        if (gw && !acked.has(gw.id) && !seen.has(gw.id)) {
          seen.set(gw.id, gw);
        }
      }
      return Array.from(seen.values());
    },
  });

  useEffect(() => {
    if (!openGw && pending && pending.length > 0) setOpenGw(pending[0]);
  }, [pending, openGw]);

  const { data: summary } = useQuery({
    queryKey: ["agent-results-summary", agentId, openGw?.id],
    enabled: !!agentId && !!openGw?.id,
    queryFn: async (): Promise<{ rows: ResultsRow[]; topScore: number; topTicket: string | null; winners: number; total: number } | null> => {
      const { data } = await supabase
        .from("entries")
        .select("id, ticket_number, customer_phone, total_points, rank")
        .eq("agent_id", agentId)
        .eq("gameweek_id", openGw!.id)
        .order("total_points", { ascending: false });
      const rows = (data || []) as ResultsRow[];
      let topScore = 0; let topTicket: string | null = null; let winners = 0;
      for (const r of rows) {
        if ((r.total_points ?? 0) > topScore) { topScore = r.total_points ?? 0; topTicket = r.ticket_number; }
        if (r.rank && r.rank <= 30) winners++;
      }
      return { rows, topScore, topTicket, winners, total: rows.length };
    },
  });

  const handleClose = () => {
    if (openGw) ack(openGw.id);
    setOpenGw(null);
  };

  const handlePrint = () => window.print();

  if (!openGw || !summary) return null;

  return (
    <Dialog open={!!openGw} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" />
            GW{openGw.gw_number} {openGw.league} results are in!
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 print:p-6">
          <div className="hidden print:block text-center mb-4">
            <h2 className="text-2xl font-bold">5LIGA — {businessName}</h2>
            <p className="text-sm">{openGw.league} Gameweek {openGw.gw_number} Results</p>
            <p className="text-xs text-muted-foreground">Printed: {new Date().toLocaleString()}</p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground uppercase">Your entries</p>
              <p className="text-2xl font-bold">{summary.total}</p>
            </div>
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground uppercase">Top score</p>
              <p className="text-2xl font-bold">{summary.topScore}</p>
              {summary.topTicket && <p className="text-[10px] font-mono text-muted-foreground truncate">{summary.topTicket}</p>}
            </div>
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground uppercase">Prize winners</p>
              <p className="text-2xl font-bold text-primary">{summary.winners}</p>
            </div>
          </div>

          {summary.winners > 0 && (
            <div>
              <p className="text-sm font-semibold mb-2">Winners from your shop</p>
              <div className="border rounded-md divide-y max-h-64 overflow-auto print:max-h-none print:overflow-visible">
                {summary.rows.filter((r) => r.rank && r.rank <= 30).map((r) => (
                  <div key={r.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs">{r.ticket_number}</span>
                      <span className="font-mono text-xs text-muted-foreground">{maskPhone(r.customer_phone)}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-muted-foreground">#{r.rank}</span>
                      <span className="text-xs font-bold">{r.total_points}pts</span>
                      <span className="text-xs font-bold text-primary">{formatNGN(prizeForRank(r.rank))}</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground mt-2">
                Prizes are paid directly to customers by 5Liga. Customers can check their wallet on 5liga.com.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={handlePrint} className="min-h-[44px]">
            <Printer className="h-4 w-4 mr-1" /> Print Results Summary
          </Button>
          <Button onClick={handleClose} className="min-h-[44px]">Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AgentResultsModal;
