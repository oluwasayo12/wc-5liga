import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Search, Activity, Lock, Unlock, Wifi, WifiOff, PowerOff, Users } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { formatNGN } from "@/lib/admin-agents-types";

interface CustomerSession {
  id: string;
  league: string;
  credits_purchased: number;
  credits_used: number;
  credits_remaining: number;
  amount_charged: number;
  customer_phone: string | null;
  started_at: string;
}
interface LiveRow {
  session_id: string;
  agent_id: string;
  agent_code: string | null;
  business_name: string;
  state: string | null;
  wallet_balance: number;
  device_uuid: string;
  device_id: string;
  device_name: string | null;
  licence_end: string | null;
  locked: boolean;
  last_seen_at: string;
  created_at: string;
  expires_at: string;
  customer_session: CustomerSession | null;
}

const RECENT_THRESHOLD_MS = 60_000; // <60s = "online"

const formatRelative = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 10_000) return "just now";
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
};

const LiveTerminals = ({ onSelectAgent }: { onSelectAgent: (id: string) => void }) => {
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [confirmEnd, setConfirmEnd] = useState<LiveRow | null>(null);
  const [ending, setEnding] = useState(false);
  const [tick, setTick] = useState(0); // refresh "last seen" labels

  const { data, isLoading } = useQuery({
    queryKey: ["admin-live-terminals"],
    queryFn: async () => (await adminFetch("live-terminals")) as { rows: LiveRow[]; count: number; with_customer: number },
    refetchInterval: 30_000, // safety net
  });

  // Realtime: refetch on any change to device_sessions or terminal_customer_sessions
  useEffect(() => {
    const channel = supabase
      .channel("admin-live-terminals")
      .on("postgres_changes", { event: "*", schema: "public", table: "device_sessions" },
        () => qc.invalidateQueries({ queryKey: ["admin-live-terminals"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "terminal_customer_sessions" },
        () => qc.invalidateQueries({ queryKey: ["admin-live-terminals"] }))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  // Tick every 15s so "last seen 1m ago" labels stay fresh
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  const rows = data?.rows ?? [];

  const filtered = useMemo(() => {
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) =>
      r.business_name.toLowerCase().includes(q) ||
      (r.agent_code || "").toLowerCase().includes(q) ||
      (r.device_id || "").toLowerCase().includes(q) ||
      (r.device_name || "").toLowerCase().includes(q) ||
      (r.state || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const stats = useMemo(() => {
    const online = rows.filter((r) => Date.now() - new Date(r.last_seen_at).getTime() < RECENT_THRESHOLD_MS).length;
    const locked = rows.filter((r) => r.locked).length;
    const withCustomer = rows.filter((r) => r.customer_session).length;
    return { total: rows.length, online, locked, withCustomer };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tick]);

  const handleForceEnd = async () => {
    if (!confirmEnd) return;
    setEnding(true);
    try {
      const res = await adminFetch("force-end-session", { session_id: confirmEnd.session_id });
      const refunded = Number(res?.refunded ?? 0);
      toast({
        title: "Terminal session ended",
        description: refunded > 0
          ? `Refunded ${formatNGN(refunded)} to ${confirmEnd.business_name}'s wallet`
          : `Session for ${confirmEnd.business_name} closed`,
      });
      setConfirmEnd(null);
      qc.invalidateQueries({ queryKey: ["admin-live-terminals"] });
      qc.invalidateQueries({ queryKey: ["admin-agents-summary"] });
    } catch (err: any) {
      toast({ title: "Failed to end session", description: err.message, variant: "destructive" });
    } finally {
      setEnding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Stat strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> Active</div>
            <p className="text-2xl font-bold">{stats.total}</p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/10">
          <CardContent className="py-3">
            <div className="text-xs uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><Wifi className="h-3.5 w-3.5" /> Online (&lt;1m)</div>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{stats.online}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> With customer</div>
            <p className="text-2xl font-bold">{stats.withCustomer}</p>
          </CardContent>
        </Card>
        <Card className={stats.locked > 0 ? "border-amber-200 bg-amber-50/40 dark:bg-amber-950/10" : ""}>
          <CardContent className="py-3">
            <div className="text-xs uppercase text-muted-foreground flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Locked</div>
            <p className={`text-2xl font-bold ${stats.locked > 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>{stats.locked}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agent, code, device, state…" className="pl-9" />
        </div>
        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Live updates via realtime
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground py-6">Loading live terminals…</p>
      ) : filtered.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">
          {rows.length === 0 ? "No active terminal sessions right now" : "No terminals match your search"}
        </CardContent></Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm min-w-[1000px]">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Agent</th>
                  <th className="px-3 py-2 font-medium">Device</th>
                  <th className="px-3 py-2 font-medium">Last seen</th>
                  <th className="px-3 py-2 font-medium">Started</th>
                  <th className="px-3 py-2 font-medium">Customer session</th>
                  <th className="px-3 py-2 font-medium text-right">Wallet</th>
                  {isSuperAdmin && <th className="px-3 py-2 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((r) => {
                  const lastSeenMs = Date.now() - new Date(r.last_seen_at).getTime();
                  const online = lastSeenMs < RECENT_THRESHOLD_MS;
                  const stale = lastSeenMs > 5 * 60_000;
                  return (
                    <tr key={r.session_id} className="hover:bg-muted/40">
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col gap-1">
                          {online ? (
                            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-emerald-200 text-[10px] w-fit">
                              <Wifi className="h-3 w-3 mr-1" /> Online
                            </Badge>
                          ) : stale ? (
                            <Badge variant="outline" className="text-muted-foreground text-[10px] w-fit">
                              <WifiOff className="h-3 w-3 mr-1" /> Stale
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] w-fit"><Wifi className="h-3 w-3 mr-1" /> Idle</Badge>
                          )}
                          {r.locked && (
                            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] w-fit">
                              <Lock className="h-3 w-3 mr-1" /> Locked
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          className="text-left hover:underline"
                          onClick={() => onSelectAgent(r.agent_id)}
                        >
                          <div className="font-medium">{r.business_name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{r.agent_code || "—"} · {r.state || "—"}</div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-xs">{r.device_id}</div>
                        <div className="text-[11px] text-muted-foreground">{r.device_name || "Unnamed"}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className={online ? "text-emerald-700 dark:text-emerald-400 font-medium" : ""}>{formatRelative(r.last_seen_at)}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{formatRelative(r.created_at)}</td>
                      <td className="px-3 py-2.5">
                        {r.customer_session ? (
                          <div className="text-xs">
                            <div className="font-medium">{r.customer_session.league} · {r.customer_session.credits_remaining}/{r.customer_session.credits_purchased} credits left</div>
                            <div className="text-muted-foreground">
                              {r.customer_session.customer_phone || "Phone pending"} · {formatNGN(r.customer_session.amount_charged)} charged · started {formatRelative(r.customer_session.started_at)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Idle — no customer</span>
                        )}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold ${r.wallet_balance <= 0 ? "text-destructive" : ""}`}>
                        {formatNGN(r.wallet_balance)}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5"
                            onClick={() => setConfirmEnd(r)}
                          >
                            <PowerOff className="h-3.5 w-3.5 mr-1" /> Force end
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!confirmEnd} onOpenChange={(open) => !open && setConfirmEnd(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Force-end this terminal session?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>You're about to remotely close the session for <strong>{confirmEnd?.business_name}</strong> on device <span className="font-mono">{confirmEnd?.device_id}</span>.</p>
                {confirmEnd?.customer_session ? (
                  <p className="text-amber-700 dark:text-amber-400">
                    There's an active customer with <strong>{confirmEnd.customer_session.credits_remaining}</strong> unused credit(s). They will be auto-refunded to the agent's wallet.
                  </p>
                ) : (
                  <p className="text-muted-foreground">No active customer session — nothing to refund.</p>
                )}
                <p className="text-xs text-muted-foreground">The agent will need to sign in again on the device to continue.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleForceEnd(); }}
              disabled={ending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {ending ? "Ending…" : "Force end session"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default LiveTerminals;
