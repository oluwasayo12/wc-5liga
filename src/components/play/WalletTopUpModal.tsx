import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const TOP_UP_AMOUNTS = [500, 1000, 2000, 5000];

interface WalletTopUpModalProps {
  open: boolean;
  onClose: () => void;
  currentBalance: number;
  onSuccess?: () => void;
}

const WalletTopUpModal = ({ open, onClose, currentBalance, onSuccess }: WalletTopUpModalProps) => {
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const handlePay = async () => {
    if (!selected) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("wallet-topup", {
        body: { amount: selected },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      const newBalance = (currentBalance ?? 0) + selected;
      toast.success(`₦${selected.toLocaleString()} added to your wallet!`, {
        description: `New balance: ₦${newBalance.toLocaleString()}`,
      });
      setSelected(null);
      onClose();
      onSuccess?.();
    } catch (err: any) {
      toast.error(err.message || "Top-up failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Top Up Wallet</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Current balance: <span className="font-semibold text-foreground">₦{Number(currentBalance).toLocaleString()}</span>
        </p>

        <div className="grid grid-cols-2 gap-3 my-4">
          {TOP_UP_AMOUNTS.map((amt) => (
            <button
              key={amt}
              onClick={() => setSelected(amt)}
              className={`p-3 rounded-md border-2 text-sm font-semibold transition-colors ${
                selected === amt
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border hover:border-primary/50"
              }`}
            >
              ₦{amt.toLocaleString()}
            </button>
          ))}
        </div>

        <Button className="w-full" disabled={!selected || loading} onClick={handlePay}>
          {loading ? "Processing…" : `Top Up${selected ? ` — ₦${selected.toLocaleString()}` : ""}`}
        </Button>
        <p className="text-xs text-center text-muted-foreground mt-1">
          Funds are added instantly to your wallet.
        </p>
      </DialogContent>
    </Dialog>
  );
};

export default WalletTopUpModal;
