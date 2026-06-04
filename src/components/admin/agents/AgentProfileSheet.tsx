import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, CheckCircle2, XCircle, RefreshCw, Phone, Mail, MapPin, Wallet as WalletIcon, Smartphone, FileText, Loader2, Plus, Minus } from "lucide-react";
import { toast } from "sonner";
import { NIGERIAN_STATES } from "@/lib/nigeria-states";
import { type AgentRow, type AgentDevice, type AgentTransaction, type AgentEntry, formatNGN, statusBadgeClass } from "@/lib/admin-agents-types";

interface Props {
  agentId: string | null;
  onClose: () => void;
}

interface ProfileResponse {
  agent: AgentRow;
  devices: AgentDevice[];
  transactions: AgentTransaction[];
  entries: AgentEntry[];
}

const AgentProfileSheet = ({ agentId, onClose }: Props) => {
  const qc = useQueryClient();
  const [acting, setActing] = useState(false);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditDesc, setCreditDesc] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [edit, setEdit] = useState({ business_name: "", contact_name: "", email: "", state: "", lga: "", address: "" });
  const [editDirty, setEditDirty] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-agent-profile", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const res = await adminFetch(`agent-profile&agent_id=${agentId}`) as ProfileResponse;
      // Seed edit state
      setEdit({
        business_name: res.agent.business_name || "",
        contact_name: res.agent.contact_name || "",
        email: res.agent.email || "",
        state: res.agent.state || "",
        lga: res.agent.lga || "",
        address: res.agent.address || "",
      });
      setEditDirty(false);
      return res;
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-agent-profile", agentId] });
    qc.invalidateQueries({ queryKey: ["admin-agents-list"] });
    qc.invalidateQueries({ queryKey: ["admin-agents-summary"] });
    qc.invalidateQueries({ queryKey: ["admin-wallet-oversight"] });
  };

  const updateStatus = async (status: "active" | "suspended", reason?: string) => {
    if (!agentId) return;
    setActing(true);
    try {
      await adminFetch("update-agent-status", { agent_id: agentId, status, reason });
      toast.success(status === "active" ? "Agent activated — welcome SMS sent" : "Agent suspended");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setActing(false);
    }
  };

  const adjustWallet = async (sign: 1 | -1) => {
    if (!agentId) return;
    const amt = Number(creditAmount);
    if (!Number.isFinite(amt) || amt <= 0) return toast.error("Enter a positive amount");
    if (!creditDesc.trim()) return toast.error("Description required");
    setActing(true);
    try {
      const res = await adminFetch("credit-agent-wallet", { agent_id: agentId, amount: sign * amt, description: creditDesc });
      toast.success(`Wallet updated. New balance: ${formatNGN(res.new_balance)}`);
      setCreditAmount(""); setCreditDesc("");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Adjustment failed");
    } finally {
      setActing(false);
    }
  };

  const saveDetails = async () => {
    if (!agentId) return;
    setActing(true);
    try {
      await adminFetch("update-agent-details", { agent_id: agentId, ...edit });
      toast.success("Agent details updated");
      setEditDirty(false);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setActing(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <Sheet open={!!agentId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Agent Profile
          </SheetTitle>
        </SheetHeader>

        {isLoading || !data ? (
          <div className="py-20 text-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
            Loading…
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                      <span className="truncate">{data.agent.business_name}</span>
                      {data.agent.agent_code && <span className="text-xs font-mono text-muted-foreground">{data.agent.agent_code}</span>}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{data.agent.contact_name}</p>
                  </div>
                  <Badge variant="outline" className={`capitalize ${statusBadgeClass(data.agent.status)}`}>{data.agent.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex flex-col gap-1.5 text-muted-foreground">
                  <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {data.agent.phone}</div>
                  {data.agent.email && <div className="flex items-center gap-1.5 truncate"><Mail className="h-3.5 w-3.5" /> {data.agent.email}</div>}
                  {(data.agent.state || data.agent.lga) && (
                    <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {[data.agent.lga, data.agent.state].filter(Boolean).join(", ")}</div>
                  )}
                  <div className="flex items-center gap-1.5"><WalletIcon className="h-3.5 w-3.5" /> {formatNGN(data.agent.wallet_balance)}</div>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t">
                  {data.agent.status === "pending" && (
                    <Button size="sm" onClick={() => updateStatus("active")} disabled={acting}>
                      <CheckCircle2 className="h-4 w-4 mr-1" /> Approve & Activate
                    </Button>
                  )}
                  {data.agent.status === "active" && (
                    <div className="flex flex-col gap-2 w-full">
                      <Input
                        placeholder="Suspension reason (logged for audit)"
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                      />
                      <Button size="sm" variant="outline" onClick={() => updateStatus("suspended", suspendReason)} disabled={acting}>
                        <XCircle className="h-4 w-4 mr-1" /> Suspend
                      </Button>
                    </div>
                  )}
                  {data.agent.status === "suspended" && (
                    <Button size="sm" onClick={() => updateStatus("active")} disabled={acting}>
                      <RefreshCw className="h-4 w-4 mr-1" /> Reactivate
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Tabs defaultValue="details">
              <TabsList className="w-full">
                <TabsTrigger value="details" className="flex-1 text-xs">Details</TabsTrigger>
                <TabsTrigger value="wallet" className="flex-1 text-xs">Wallet</TabsTrigger>
                <TabsTrigger value="devices" className="flex-1 text-xs">Devices ({data.devices.length})</TabsTrigger>
                <TabsTrigger value="entries" className="flex-1 text-xs">Entries ({data.entries.length})</TabsTrigger>
              </TabsList>

              {/* DETAILS */}
              <TabsContent value="details" className="space-y-3 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Business name</Label>
                    <Input value={edit.business_name} onChange={(e) => { setEdit({ ...edit, business_name: e.target.value }); setEditDirty(true); }} />
                  </div>
                  <div>
                    <Label className="text-xs">Contact name</Label>
                    <Input value={edit.contact_name} onChange={(e) => { setEdit({ ...edit, contact_name: e.target.value }); setEditDirty(true); }} />
                  </div>
                  <div>
                    <Label className="text-xs">Email</Label>
                    <Input value={edit.email} onChange={(e) => { setEdit({ ...edit, email: e.target.value }); setEditDirty(true); }} />
                  </div>
                  <div>
                    <Label className="text-xs">State</Label>
                    <Select value={edit.state} onValueChange={(v) => { setEdit({ ...edit, state: v }); setEditDirty(true); }}>
                      <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                      <SelectContent>
                        {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">LGA</Label>
                    <Input value={edit.lga} onChange={(e) => { setEdit({ ...edit, lga: e.target.value }); setEditDirty(true); }} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Address</Label>
                    <Textarea rows={2} value={edit.address} onChange={(e) => { setEdit({ ...edit, address: e.target.value }); setEditDirty(true); }} />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={saveDetails} disabled={!editDirty || acting}>Save changes</Button>
                </div>
              </TabsContent>

              {/* WALLET */}
              <TabsContent value="wallet" className="space-y-3 pt-3">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Adjust wallet balance</CardTitle></CardHeader>
                  <CardContent className="space-y-2">
                    <Input type="number" placeholder="Amount (₦)" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} />
                    <Input placeholder="Description (e.g. Promotional credit, refund #1234)" value={creditDesc} onChange={(e) => setCreditDesc(e.target.value)} />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => adjustWallet(1)} disabled={acting} className="flex-1">
                        <Plus className="h-4 w-4 mr-1" /> Credit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => adjustWallet(-1)} disabled={acting} className="flex-1">
                        <Minus className="h-4 w-4 mr-1" /> Debit
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Logged with your admin email for audit. Use for manual top-ups, refunds or promotional credits.</p>
                  </CardContent>
                </Card>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Transaction history</p>
                  <div className="border rounded-md divide-y max-h-72 overflow-auto">
                    {data.transactions.length === 0 ? (
                      <p className="px-3 py-6 text-sm text-muted-foreground text-center">No transactions yet</p>
                    ) : data.transactions.map((t) => (
                      <div key={t.id} className="flex items-center justify-between px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate">{t.description || t.type}</p>
                          <p className="text-[10px] text-muted-foreground">{new Date(t.created_at).toLocaleString()} · {t.type}</p>
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <p className={`text-sm font-semibold ${t.amount < 0 ? "text-destructive" : "text-emerald-600"}`}>
                            {t.amount < 0 ? "" : "+"}{formatNGN(t.amount)}
                          </p>
                          <p className="text-[10px] text-muted-foreground">Bal: {formatNGN(t.balance_after)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>

              {/* DEVICES */}
              <TabsContent value="devices" className="pt-3">
                <div className="border rounded-md divide-y">
                  {data.devices.length === 0 ? (
                    <p className="px-3 py-6 text-sm text-muted-foreground text-center">No devices yet</p>
                  ) : data.devices.map((d) => {
                    const expired = !d.licence_end || d.licence_end < today;
                    const eff = d.status === "suspended" ? "suspended" : (expired ? "expired" : "active");
                    return (
                      <div key={d.id} className="flex items-center justify-between px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate flex items-center gap-1.5">
                            <Smartphone className="h-3.5 w-3.5" />
                            {d.device_name || "Terminal"} <span className="font-mono text-xs text-muted-foreground">{d.device_id}</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Licence: {d.licence_start ?? "—"} → {d.licence_end ?? "—"}
                            {d.last_seen_at && ` · last seen ${new Date(d.last_seen_at).toLocaleDateString()}`}
                          </p>
                        </div>
                        <Badge variant="outline" className={`capitalize text-[10px] shrink-0 ${statusBadgeClass(eff)}`}>{eff}</Badge>
                      </div>
                    );
                  })}
                </div>
              </TabsContent>

              {/* ENTRIES */}
              <TabsContent value="entries" className="pt-3">
                <div className="border rounded-md divide-y max-h-96 overflow-auto">
                  {data.entries.length === 0 ? (
                    <p className="px-3 py-6 text-sm text-muted-foreground text-center"><FileText className="h-6 w-6 mx-auto mb-1 opacity-50" /> No entries processed</p>
                  ) : data.entries.map((e) => (
                    <div key={e.id} className="flex items-center justify-between px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-mono text-xs truncate">{e.ticket_number || "—"}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {e.league} GW{e.gw_number} · {new Date(e.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <p className="text-sm font-semibold">{e.gw_status === "scored" ? `${e.total_points ?? 0}pts` : "—"}</p>
                        {e.rank && <p className="text-[11px] text-muted-foreground">#{e.rank}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default AgentProfileSheet;
