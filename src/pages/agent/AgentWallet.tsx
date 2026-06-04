import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgent } from "@/hooks/use-agent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Wallet as WalletIcon, AlertTriangle, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";

const formatNGN = (n: number) => `₦${Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PRESETS = [5000, 10000, 20000, 50000];

const txTypeLabel: Record<string, string> = {
  topup: "Top-up",
  entry_debit: "Entry sale",
  licence_fee: "Licence fee",
  refund: "Refund",
};
const txTypeColor: Record<string, string> = {
  topup: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20",
  entry_debit: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
  licence_fee: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  refund: "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/20",
};

const AgentWallet = () => {
  const qc = useQueryClient();
  const { data: agent } = useAgent();
  const [topupOpen, setTopupOpen] = useState(false);
  const [amount, setAmount] = useState<number>(5000);
  const [custom, setCustom] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: pricing } = useQuery({
    queryKey: ["agent-pricing"],
    queryFn: async () => {
      const { data } = await supabase.from("agent_pricing").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
  });
  const minTopup = pricing?.min_wallet_topup ?? 5000;

  const { data: txns = [] } = useQuery({
    queryKey: ["agent-txns", agent?.id],
    enabled: !!agent?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("agent_wallet_transactions")
        .select("*")
        .eq("agent_id", agent!.id)
        .order("created_at", { ascending: false })
        .limit(50);
      return data || [];
    },
  });

  const lowBalance = (agent?.wallet_balance ?? 0) < minTopup;

  const finalAmount = custom ? parseInt(custom.replace(/\D/g, ""), 10) || 0 : amount;
  const validAmount = finalAmount >= minTopup;

  const handleTopUp = async () => {
    if (!validAmount) { toast.error(`Minimum top-up is ${formatNGN(minTopup)}`); return; }
    setSubmitting(true);
    // MOCK Paystack — log intent + credit immediately via server function
    console.log("[MOCK PAYSTACK] init", { agent_id: agent?.id, amount: finalAmount });
    const { data, error } = await supabase.functions.invoke("agent?action=topup-mock", {
      body: { amount: finalAmount },
    });
    setSubmitting(false);
    if (error || data?.error) { toast.error(error?.message || data?.error); return; }
    toast.success(`Wallet credited with ${formatNGN(finalAmount)}`);
    setTopupOpen(false);
    setCustom("");
    setAmount(5000);
    qc.invalidateQueries({ queryKey: ["agent-txns"] });
    qc.invalidateQueries({ queryKey: ["my-agent"] });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Wallet</h1>
        <p className="text-muted-foreground text-sm">Manage funds and view transaction history</p>
      </div>

      {lowBalance && (
        <div className="flex items-start gap-2 p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <p className="text-sm"><strong>Low balance</strong> — top up to continue processing entries.</p>
        </div>
      )}

      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <WalletIcon className="h-3.5 w-3.5" /> Current Balance
              </p>
              <p className="text-3xl md:text-4xl font-bold mt-1">{formatNGN(agent?.wallet_balance ?? 0)}</p>
            </div>
            <Button onClick={() => setTopupOpen(true)} size="lg" className="min-h-[48px]">
              Top Up Wallet
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Transaction History</CardTitle></CardHeader>
        <CardContent>
          {txns.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No transactions yet</p>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-sm min-w-[600px]">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                    <th className="px-2 py-2 font-medium whitespace-nowrap">Date</th>
                    <th className="px-2 py-2 font-medium">Type</th>
                    <th className="px-2 py-2 font-medium">Description</th>
                    <th className="px-2 py-2 font-medium text-right whitespace-nowrap">Amount</th>
                    <th className="px-2 py-2 font-medium text-right whitespace-nowrap">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {txns.map((t: { id: string; created_at: string; type: string; description: string | null; reference: string | null; amount: number; balance_after: number }) => {
                    const isCredit = Number(t.amount) > 0;
                    return (
                      <tr key={t.id}>
                        <td className="px-2 py-2 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(t.created_at).toLocaleDateString()}<br />
                          <span className="opacity-70">{new Date(t.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        </td>
                        <td className="px-2 py-2">
                          <Badge variant="outline" className={`${txTypeColor[t.type] || ""} text-xs`}>{txTypeLabel[t.type] || t.type}</Badge>
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-1.5">
                            {isCredit ? <ArrowDownLeft className="h-3.5 w-3.5 text-green-600 shrink-0" /> : <ArrowUpRight className="h-3.5 w-3.5 text-destructive shrink-0" />}
                            <span className="truncate">{t.description || "—"}</span>
                          </div>
                          {t.reference && <p className="text-xs text-muted-foreground font-mono pl-5">{t.reference}</p>}
                        </td>
                        <td className={`px-2 py-2 text-right font-semibold whitespace-nowrap ${isCredit ? "text-green-600" : "text-destructive"}`}>
                          {isCredit ? "+" : "−"}{formatNGN(Math.abs(Number(t.amount)))}
                        </td>
                        <td className="px-2 py-2 text-right whitespace-nowrap">{formatNGN(t.balance_after)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={topupOpen} onOpenChange={setTopupOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Top Up Wallet</DialogTitle>
            <DialogDescription>Choose an amount or enter a custom value (minimum {formatNGN(minTopup)}).</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant={!custom && amount === p ? "default" : "outline"}
                  onClick={() => { setAmount(p); setCustom(""); }}
                  className="min-h-[48px] text-base font-semibold"
                >
                  {formatNGN(p)}
                </Button>
              ))}
            </div>
            <div className="space-y-2 pt-2 border-t">
              <Label htmlFor="custom">Custom amount</Label>
              <div className="flex gap-2">
                <span className="flex items-center px-3 rounded-md border bg-muted text-sm font-medium">₦</span>
                <Input
                  id="custom"
                  inputMode="numeric"
                  placeholder={`Min ${minTopup.toLocaleString()}`}
                  value={custom}
                  onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground text-center pt-2">Payment via Paystack (test mode — wallet credited immediately).</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setTopupOpen(false)} className="min-h-[44px]">Cancel</Button>
            <Button onClick={handleTopUp} disabled={!validAmount || submitting} className="min-h-[44px]">
              {submitting ? "Processing…" : `Pay ${formatNGN(finalAmount)}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgentWallet;
