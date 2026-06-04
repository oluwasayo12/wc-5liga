import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgent } from "@/hooks/use-agent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Smartphone, Plus, AlertCircle, CheckCircle2, RefreshCw, Pencil } from "lucide-react";
import { toast } from "sonner";

type Device = {
  id: string;
  device_id: string;
  device_name: string | null;
  status: "active" | "inactive" | "expired" | "suspended";
  licence_start: string | null;
  licence_end: string | null;
  licence_fee: number;
};

const formatNGN = (n: number) => `₦${Number(n || 0).toLocaleString("en-NG")}`;

const computeDisplayStatus = (d: Device): Device["status"] => {
  if (d.status === "suspended") return "suspended";
  if (d.licence_end && new Date(d.licence_end) < new Date()) return "expired";
  return d.status;
};

const daysRemaining = (end: string | null): number | null => {
  if (!end) return null;
  const ms = new Date(end).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
};

const statusVariant = (s: string): "default" | "secondary" | "destructive" | "outline" => {
  if (s === "active") return "default";
  if (s === "expired") return "destructive";
  if (s === "suspended") return "outline";
  return "secondary";
};

const AgentDevices = () => {
  const qc = useQueryClient();
  const { data: agent } = useAgent();
  const [activateOpen, setActivateOpen] = useState(false);
  const [activateName, setActivateName] = useState("");
  const [activating, setActivating] = useState(false);
  const [activationResult, setActivationResult] = useState<{ device_id: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const { data: pricing } = useQuery({
    queryKey: ["agent-pricing"],
    queryFn: async () => {
      const { data } = await supabase.from("agent_pricing").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
  });
  const fee = pricing?.device_licence_annual ?? 15000;

  const { data: devices = [], isLoading } = useQuery({
    queryKey: ["agent-devices", agent?.id],
    enabled: !!agent?.id,
    queryFn: async (): Promise<Device[]> => {
      const { data, error } = await supabase
        .from("agent_devices")
        .select("id, device_id, device_name, status, licence_start, licence_end, licence_fee")
        .eq("agent_id", agent!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as Device[];
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["agent-devices"] });
    qc.invalidateQueries({ queryKey: ["my-agent"] });
  };

  const insufficient = (agent?.wallet_balance ?? 0) < fee;

  const handleActivate = async () => {
    if (!activateName.trim()) { toast.error("Enter a device name"); return; }
    setActivating(true);
    const { data, error } = await supabase.functions.invoke("agent?action=activate-device", {
      body: { device_name: activateName.trim() },
    });
    setActivating(false);
    if (error) { toast.error(error.message); return; }
    if (data?.error) { toast.error(data.error); return; }
    setActivationResult({ device_id: data.device_id });
    refresh();
  };

  const closeActivateModal = () => {
    setActivateOpen(false);
    setActivateName("");
    setActivationResult(null);
  };

  const handleRenew = async (d: Device) => {
    const { data, error } = await supabase.functions.invoke("agent?action=renew-device", {
      body: { device_uuid: d.id },
    });
    if (error || data?.error) { toast.error(error?.message || data.error); return; }
    toast.success("Device renewed");
    refresh();
  };

  const handleToggleSuspend = async (d: Device, newSuspended: boolean) => {
    const { error } = await supabase.rpc("agent_update_device", {
      _device_uuid: d.id,
      _new_status: newSuspended ? "suspended" : "active",
      _new_name: null,
    });
    if (error) { toast.error(error.message); return; }
    toast.success(newSuspended ? "Device suspended" : "Device reactivated");
    refresh();
  };

  const handleSaveName = async (d: Device) => {
    const { error } = await supabase.rpc("agent_update_device", {
      _device_uuid: d.id, _new_status: null, _new_name: editName.trim(),
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Name updated");
    setEditingId(null);
    refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">My Devices</h1>
          <p className="text-muted-foreground text-sm">Activate and manage POS terminals</p>
        </div>
        <Button onClick={() => setActivateOpen(true)} className="min-h-[44px]">
          <Plus className="h-4 w-4 mr-1.5" /> Activate New Device
        </Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : devices.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            <Smartphone className="h-10 w-10 mx-auto mb-2 opacity-50" />
            <p>No devices yet. Activate your first device to start selling tickets.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {devices.map((d) => {
            const display = computeDisplayStatus(d);
            const days = daysRemaining(d.licence_end);
            return (
              <Card key={d.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                        <Smartphone className="h-4 w-4 shrink-0" />
                        <span className="font-mono text-sm">{d.device_id}</span>
                        <Badge variant={statusVariant(display)} className="capitalize">{display}</Badge>
                      </CardTitle>
                      {editingId === d.id ? (
                        <div className="flex gap-2 mt-2">
                          <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-8 text-sm" autoFocus />
                          <Button size="sm" onClick={() => handleSaveName(d)} className="min-h-[32px]">Save</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditingId(null)} className="min-h-[32px]">Cancel</Button>
                        </div>
                      ) : (
                        <button
                          className="text-sm text-muted-foreground mt-0.5 hover:text-foreground inline-flex items-center gap-1.5"
                          onClick={() => { setEditingId(d.id); setEditName(d.device_name || ""); }}
                        >
                          {d.device_name || "Unnamed device"} <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Licence start</p>
                      <p>{d.licence_start ? new Date(d.licence_start).toLocaleDateString() : "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Licence end</p>
                      <p>{d.licence_end ? new Date(d.licence_end).toLocaleDateString() : "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Days left</p>
                      <p className={days !== null && days <= 30 ? "text-destructive font-medium" : ""}>{days ?? "—"}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t flex-wrap">
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`susp-${d.id}`}
                        checked={d.status !== "suspended"}
                        onCheckedChange={(v) => handleToggleSuspend(d, !v)}
                        disabled={display === "expired"}
                      />
                      <Label htmlFor={`susp-${d.id}`} className="text-xs cursor-pointer">{d.status === "suspended" ? "Suspended" : "Enabled"}</Label>
                    </div>
                    {display === "expired" && (
                      <Button size="sm" onClick={() => handleRenew(d)} className="min-h-[36px]">
                        <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Renew ({formatNGN(fee)})
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={activateOpen} onOpenChange={(o) => { if (!o) closeActivateModal(); else setActivateOpen(true); }}>
        <DialogContent className="max-w-md">
          {activationResult ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-primary" /> Device Activated
                </DialogTitle>
                <DialogDescription>Sign in to your terminal using this Device ID:</DialogDescription>
              </DialogHeader>
              <div className="bg-primary/10 border-2 border-primary rounded-lg p-6 text-center my-2">
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Device ID</p>
                <p className="text-2xl font-mono font-bold text-primary tracking-wider">{activationResult.device_id}</p>
              </div>
              <p className="text-xs text-muted-foreground text-center">Licence valid for 365 days from today.</p>
              <DialogFooter>
                <Button onClick={closeActivateModal} className="w-full min-h-[44px]">Done</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Activate New Device</DialogTitle>
                <DialogDescription>Annual device licence: <span className="font-semibold text-foreground">{formatNGN(fee)}</span> — deducted from your wallet.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-2">
                  <Label htmlFor="dname">Device name</Label>
                  <Input id="dname" value={activateName} onChange={(e) => setActivateName(e.target.value)} placeholder="e.g. Counter 1, Cashier Terminal" maxLength={60} />
                </div>
                <div className="bg-muted rounded-md p-3 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Wallet balance</span><span className="font-medium">{formatNGN(agent?.wallet_balance ?? 0)}</span></div>
                  <div className="flex justify-between mt-1"><span className="text-muted-foreground">Licence fee</span><span className="font-medium">−{formatNGN(fee)}</span></div>
                  <div className="flex justify-between pt-2 mt-2 border-t"><span>Balance after</span><span className="font-bold">{formatNGN((agent?.wallet_balance ?? 0) - fee)}</span></div>
                </div>
                {insufficient && (
                  <div className="flex items-start gap-2 p-3 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 text-sm">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>Insufficient wallet balance. Top up at least {formatNGN(fee)} to activate a device.</span>
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={closeActivateModal} className="min-h-[44px]">Cancel</Button>
                <Button onClick={handleActivate} disabled={insufficient || activating || !activateName.trim()} className="min-h-[44px]">
                  {activating ? "Activating…" : "Confirm & Activate"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgentDevices;
