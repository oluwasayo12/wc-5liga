import { useState } from "react";
import ShareCard from "./ShareCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Player, Gameweek } from "@/lib/team-types";
import PositionBadge from "./PositionBadge";
import WalletTopUpModal from "./WalletTopUpModal";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { CheckCircle2, Wallet, ArrowRight } from "lucide-react";

type Step = "review" | "payment" | "confirmation";
type PaymentMethod = "wallet";

interface SubmitModalProps {
  open: boolean;
  onClose: () => void;
  team: Player[];
  gameweek: Gameweek;
  entryCount: number;
  walletBalance: number;
  onSuccess: () => void;
  onRefreshBalance: () => void;
}

const PAYMENT_METHODS: { id: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { id: "wallet", label: "Wallet Balance", icon: <Wallet className="h-4 w-4" /> },
];

const SubmitModal = ({
  open,
  onClose,
  team,
  gameweek,
  entryCount,
  walletBalance,
  onSuccess,
  onRefreshBalance,
}: SubmitModalProps) => {
  const [step, setStep] = useState<Step>("review");
  const [confirmed, setConfirmed] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("wallet");
  const [loading, setLoading] = useState(false);
  const [ticketNumber, setTicketNumber] = useState("");
  const [showTopUp, setShowTopUp] = useState(false);

  const resetAndClose = () => {
    setStep("review");
    setConfirmed(false);
    setTicketNumber("");
    onClose();
  };

  const handlePay = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("submit-entry", {
        body: {
          gameweek_id: gameweek.id,
          player_ids: team.map((p) => p.id),
          payment_method: paymentMethod,
        },
      });

      if (error) {
        toast.error("Submission failed. Please try again.");
        setLoading(false);
        return;
      }

      if (data?.error) {
        toast.error(data.error);
        setLoading(false);
        return;
      }

      setTicketNumber(data.ticket_number);
      onRefreshBalance();
      setStep("confirmation");
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && resetAndClose()}>
        <DialogContent className="sm:max-w-md">
          {/* Step indicators */}
          <div className="flex items-center gap-2 mb-2">
            {(["review", "payment", "confirmation"] as Step[]).map((s, i) => (
              <div key={s} className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                    step === s ? "bg-primary text-primary-foreground" : i < ["review", "payment", "confirmation"].indexOf(step) ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {i + 1}
                </div>
                {i < 2 && <div className="w-6 h-px bg-border" />}
              </div>
            ))}
          </div>

          {/* STEP 1: Review */}
          {step === "review" && (
            <>
              <DialogHeader>
                <DialogTitle>Review Your Team</DialogTitle>
              </DialogHeader>

              <div className="text-sm text-muted-foreground mb-3">
                {gameweek.league} — GW{gameweek.gw_number} · Entry {entryCount + 1} of 10
              </div>

              <div className="space-y-2 mb-4">
                {team.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 p-2 rounded-md border bg-background">
                    <PositionBadge position={p.position} />
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.club}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-md bg-muted text-sm font-medium text-center mb-4">
                Entry cost: ₦100
              </div>

              <div className="flex items-start gap-2 mb-4">
                <Checkbox
                  id="confirm"
                  checked={confirmed}
                  onCheckedChange={(v) => setConfirmed(v === true)}
                />
                <label htmlFor="confirm" className="text-sm leading-tight cursor-pointer">
                  I confirm this team and agree to the ₦100 charge.
                </label>
              </div>

              <Button className="w-full" disabled={!confirmed} onClick={() => setStep("payment")}>
                Continue to Payment <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </>
          )}

          {/* STEP 2: Payment */}
          {step === "payment" && (
            <>
              <DialogHeader>
                <DialogTitle>Payment</DialogTitle>
              </DialogHeader>

              <div className="space-y-2 mb-4">
                {PAYMENT_METHODS.map((pm) => (
                  <button
                    key={pm.id}
                    onClick={() => setPaymentMethod(pm.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-md border-2 text-sm transition-colors ${
                      paymentMethod === pm.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    {pm.icon}
                    <span className="font-medium">{pm.label}</span>
                    {pm.id === "wallet" && (
                      <span className="ml-auto text-xs text-muted-foreground">
                        ₦{walletBalance.toLocaleString()}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {paymentMethod === "wallet" && walletBalance < 100 && (
                <div className="text-sm text-destructive mb-3">
                  Insufficient balance.{" "}
                  <button className="underline font-medium" onClick={() => setShowTopUp(true)}>
                    Top up wallet
                  </button>
                </div>
              )}

              <Button
                className="w-full"
                size="lg"
                disabled={loading || (paymentMethod === "wallet" && walletBalance < 100)}
                onClick={handlePay}
              >
                {loading ? "Processing…" : "Pay ₦100"}
              </Button>

              <button className="text-sm text-muted-foreground hover:text-foreground w-full text-center mt-2" onClick={() => setStep("review")}>
                ← Back to review
              </button>
            </>
          )}

          {/* STEP 3: Confirmation */}
          {step === "confirmation" && (
            <>
              <div className="flex flex-col items-center text-center py-4">
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mb-4 animate-fade-in-up">
                  <CheckCircle2 className="h-8 w-8 text-green-600" />
                </div>
                <h3 className="text-lg font-bold mb-1">Entry Submitted! 🎉</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Your ticket number is:
                </p>
                <div className="px-4 py-2 rounded-md bg-muted font-mono text-lg font-bold tracking-wider mb-6">
                  {ticketNumber}
                </div>

                <div className="w-full space-y-2 mb-4">
                  {team.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 p-2 rounded-md border bg-background text-left">
                      <PositionBadge position={p.position} />
                      <span className="text-sm font-medium">{p.name}</span>
                      <span className="text-xs text-muted-foreground ml-auto">{p.club}</span>
                    </div>
                  ))}
                </div>
                </div>

                <ShareCard team={team} gameweek={gameweek} ticketNumber={ticketNumber} />

              <div className="space-y-2">
                <Button className="w-full" onClick={() => { resetAndClose(); onSuccess(); }}>
                  Submit Another Entry
                </Button>
                <Button variant="outline" className="w-full" onClick={resetAndClose}>
                  View My Entries
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <WalletTopUpModal
        open={showTopUp}
        onClose={() => { setShowTopUp(false); onRefreshBalance(); }}
        currentBalance={walletBalance}
      />
    </>
  );
};

export default SubmitModal;
