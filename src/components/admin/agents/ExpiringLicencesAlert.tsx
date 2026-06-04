import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Clock, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatNGN } from "@/lib/admin-agents-types";

type ExpiringDevice = {
  id: string;
  device_id: string;
  device_name: string | null;
  licence_end: string;
  business_name?: string;
  agent_code?: string;
  agent_id: string;
  days_until_expiry: number;
};

interface Props {
  onSelectAgent: (agentId: string) => void;
  onReviewAll: () => void;
}

const computeNewExpiry = (currentEnd: string | null): string => {
  // Mirrors agent_renew_device: GREATEST(current_end, today) + 365 days
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const cur = currentEnd ? new Date(currentEnd + "T00:00:00Z") : today;
  const base = cur > today ? cur : today;
  base.setUTCDate(base.getUTCDate() + 365);
  return base.toISOString().slice(0, 10);
};

const ExpiringLicencesAlert = ({ onSelectAgent, onReviewAll }: Props) => {
  const qc = useQueryClient();
  const [pending, setPending] = useState<ExpiringDevice | null>(null);
  const [renewing, setRenewing] = useState(false);

  const { data: expirations = [] } = useQuery({
    queryKey: ["admin-upcoming-expirations"],
    queryFn: async () => (await adminFetch("upcoming-expirations")) as ExpiringDevice[],
  });

  const { data: pricing } = useQuery({
    queryKey: ["admin-agent-pricing"],
    queryFn: async () => (await adminFetch("get-agent-pricing")) as { device_licence_annual: number } | null,
  });

  const fee = Number(pricing?.device_licence_annual) || 15000;
  const expiring7 = expirations.filter((d) => d.days_until_expiry <= 7);

  if (expiring7.length === 0) return null;

  const handleRenew = async () => {
    if (!pending) return;
    setRenewing(true);
    try {
      const res = await adminFetch("renew-device", { device_uuid: pending.id }) as { licence_end: string; new_balance: number };
      toast.success(`Renewed — new expiry ${res.licence_end}. Wallet: ${formatNGN(res.new_balance)}`);
      setPending(null);
      qc.invalidateQueries({ queryKey: ["admin-upcoming-expirations"] });
      qc.invalidateQueries({ queryKey: ["admin-devices-list"] });
      qc.invalidateQueries({ queryKey: ["admin-agents-summary"] });
      qc.invalidateQueries({ queryKey: ["admin-wallet-oversight"] });
      qc.invalidateQueries({ queryKey: ["admin-agent-profile", pending.agent_id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Renewal failed");
    } finally {
      setRenewing(false);
    }
  };

  return (
    <>
      <Alert className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-900/50">
        <Clock className="h-4 w-4 text-amber-600" />
        <AlertTitle className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-amber-900 dark:text-amber-200">
            {expiring7.length} device licence{expiring7.length === 1 ? "" : "s"} expiring in the next 7 days
          </span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onReviewAll}>
            Review in Devices →
          </Button>
        </AlertTitle>
        <AlertDescription>
          <div className="mt-2 space-y-1 max-h-56 overflow-auto">
            {[...expiring7]
              .sort((a, b) => a.days_until_expiry - b.days_until_expiry)
              .map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-sm hover:bg-amber-100/60 dark:hover:bg-amber-900/20 transition"
                >
                  <button
                    type="button"
                    onClick={() => onSelectAgent(d.agent_id)}
                    className="min-w-0 truncate text-left flex-1"
                  >
                    <span className="font-medium">{d.business_name || "Agent"}</span>
                    {d.agent_code && <span className="text-xs font-mono text-muted-foreground ml-1.5">{d.agent_code}</span>}
                    <span className="text-muted-foreground"> · {d.device_name || d.device_id}</span>
                  </button>
                  <span className="shrink-0 flex items-center gap-2">
                    <span className="text-right">
                      <span className={`block text-xs font-semibold ${d.days_until_expiry <= 3 ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`}>
                        {d.days_until_expiry === 0 ? "today" : d.days_until_expiry === 1 ? "1 day" : `${d.days_until_expiry} days`}
                      </span>
                      <span className="block text-[10px] text-muted-foreground tabular-nums">{d.licence_end}</span>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => setPending(d)}
                    >
                      <RefreshCw className="h-3 w-3 mr-1" /> Renew
                    </Button>
                  </span>
                </div>
              ))}
          </div>
        </AlertDescription>
      </Alert>

      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Renew device licence?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Renew <span className="font-semibold">{pending?.device_name || pending?.device_id}</span> for{" "}
                  <span className="font-semibold">{pending?.business_name}</span>
                  {pending?.agent_code && <span className="font-mono text-xs text-muted-foreground"> ({pending.agent_code})</span>}.
                </p>
                <div className="rounded-md border bg-muted/40 p-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-muted-foreground">Renewal fee</p>
                    <p className="text-base font-semibold text-foreground">{formatNGN(fee)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Current expiry</p>
                    <p className="font-medium text-foreground tabular-nums">{pending?.licence_end ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">New expiry</p>
                    <p className="font-medium text-foreground tabular-nums">
                      {pending ? computeNewExpiry(pending.licence_end) : "—"}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Fee is debited from the agent's wallet. If the wallet has insufficient funds the renewal will fail.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={renewing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleRenew(); }} disabled={renewing}>
              {renewing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Renewing…</> : <>Renew now</>}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default ExpiringLicencesAlert;
