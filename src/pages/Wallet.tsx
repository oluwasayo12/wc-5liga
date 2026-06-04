import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Wallet as WalletIcon, Plus, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import WalletTopUpModal from "@/components/play/WalletTopUpModal";

const TOP_UP_AMOUNTS = [500, 1000, 2000, 5000];

const Wallet = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");

  const { user, isReady } = useAuth();

  useEffect(() => {
    if (isReady && !user) navigate("/login");
  }, [user, isReady, navigate]);

  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("profiles").select("wallet_balance").eq("id", user.id).single();
      return data;
    },
    enabled: !!user,
  });

  const { data: transactions = [], isLoading } = useQuery({
    queryKey: ["wallet-transactions", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data } = await supabase
        .from("wallet_transactions")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      return data || [];
    },
    enabled: !!user,
  });

  const balance = profile?.wallet_balance ?? 0;

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["profile"] });
    queryClient.invalidateQueries({ queryKey: ["profile-nav"] });
    queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
    queryClient.invalidateQueries({ queryKey: ["wallet-balance"] });
  };

  const handleWithdraw = () => {
    if (!bankName || !accountNumber) { toast.error("Fill in all bank details"); return; }
    toast.success("Withdrawal request submitted. You'll be credited within 24 hours.");
    setWithdrawOpen(false);
    setBankName("");
    setAccountNumber("");
  };

  return (
    <div className="container py-8 max-w-2xl">
      {/* Balance Card */}
      <Card className="mb-8 bg-[image:var(--hero-gradient)] text-primary-foreground">
        <CardContent className="p-6">
          <div className="flex items-center gap-2 mb-2 opacity-80">
            <WalletIcon className="h-5 w-5" />
            <span className="text-sm font-medium">Wallet Balance</span>
          </div>
          <p className="text-4xl font-black mb-4">₦{Number(balance).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</p>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setTopUpOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Top Up
            </Button>
            <Button variant="secondary" onClick={() => setWithdrawOpen(true)}>
              <ArrowUpRight className="h-4 w-4 mr-1" /> Withdraw
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Transaction History */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Transaction History</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Loading…</p>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No transactions yet. Top up your wallet to get started!</p>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full text-sm min-w-[480px]">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left px-3 py-2 font-medium whitespace-nowrap">Date</th>
                      <th className="text-left px-3 py-2 font-medium">Description</th>
                      <th className="text-right px-3 py-2 font-medium whitespace-nowrap">Amount</th>
                      <th className="text-right px-3 py-2 font-medium whitespace-nowrap">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {transactions.map((t: any) => (
                      <tr key={t.id} className="hover:bg-muted/30">
                        <td className="px-3 py-2 text-muted-foreground text-xs whitespace-nowrap">{new Date(t.created_at).toLocaleDateString()}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            {t.type === "credit" ? (
                              <ArrowDownLeft className="h-3.5 w-3.5 text-green-600 shrink-0" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5 text-destructive shrink-0" />
                            )}
                            <span className="truncate">{t.description}</span>
                          </div>
                        </td>
                        <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${t.type === "credit" ? "text-green-600" : "text-destructive"}`}>
                          {t.type === "credit" ? "+" : "−"}₦{Number(t.amount).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">₦{Number(t.balance_after).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <WalletTopUpModal
        open={topUpOpen}
        onClose={() => setTopUpOpen(false)}
        currentBalance={balance}
        onSuccess={refreshAll}
      />

      {/* Withdraw Modal */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Request Withdrawal</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium mb-1 block">Bank Name</label>
              <Input placeholder="e.g. GTBank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Account Number</label>
              <Input placeholder="0123456789" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} maxLength={10} />
            </div>
            <div className="p-3 rounded-lg bg-muted/50 text-sm">
              <p className="font-medium">Available: ₦{Number(balance).toLocaleString()}</p>
            </div>
            <Button onClick={handleWithdraw} disabled={!bankName || !accountNumber} className="w-full">
              Request Withdrawal
            </Button>
            <p className="text-xs text-muted-foreground text-center">Withdrawals are processed within 24 hours</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Wallet;
