import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Search, AlertCircle, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { NIGERIAN_STATES } from "@/lib/nigeria-states";
import { type DeviceWithAgent, formatNGN, statusBadgeClass } from "@/lib/admin-agents-types";

const DevicesManager = ({ onSelectAgent }: { onSelectAgent: (id: string) => void }) => {
  const qc = useQueryClient();
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";

  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "expired" | "suspended">("all");
  const [stateFilter, setStateFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [acting, setActing] = useState(false);

  const { data: devices = [], isLoading } = useQuery({
    queryKey: ["admin-devices-list", statusFilter, stateFilter],
    queryFn: async () => {
      const params: string[] = [];
      if (statusFilter !== "all") params.push(`status=${statusFilter}`);
      if (stateFilter !== "all") params.push(`state=${encodeURIComponent(stateFilter)}`);
      const qs = params.length ? `&${params.join("&")}` : "";
      return (await adminFetch(`list-devices${qs}`)) as DeviceWithAgent[];
    },
  });

  const { data: revenueData = [] } = useQuery({
    queryKey: ["admin-licence-revenue"],
    queryFn: async () => (await adminFetch("device-licence-revenue")) as { month: string; revenue: number }[],
  });

  const { data: expirations = [] } = useQuery({
    queryKey: ["admin-upcoming-expirations"],
    queryFn: async () => (await adminFetch("upcoming-expirations")) as Array<{
      id: string; device_id: string; device_name: string | null; licence_end: string;
      business_name?: string; contact_name?: string; phone?: string; agent_code?: string; agent_id: string; days_until_expiry: number;
    }>,
  });

  const filtered = useMemo(() => {
    if (!search) return devices;
    const q = search.toLowerCase();
    return devices.filter((d) =>
      d.device_id.toLowerCase().includes(q) ||
      (d.device_name || "").toLowerCase().includes(q) ||
      (d.business_name || "").toLowerCase().includes(q) ||
      (d.agent_code || "").toLowerCase().includes(q)
    );
  }, [devices, search]);

  const toggleAll = (checked: boolean) => {
    if (checked) setSelected(new Set(filtered.map((d) => d.id)));
    else setSelected(new Set());
  };

  const toggleOne = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id); else next.delete(id);
    setSelected(next);
  };

  const bulk = async (op: "expire" | "suspend" | "reactivate") => {
    if (selected.size === 0) return toast.error("Select at least one device");
    if (!confirm(`Apply ${op} to ${selected.size} device(s)?`)) return;
    setActing(true);
    try {
      const res = await adminFetch("bulk-device-action", { device_ids: Array.from(selected), op });
      toast.success(`${res.updated} device(s) updated`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["admin-devices-list"] });
      qc.invalidateQueries({ queryKey: ["admin-upcoming-expirations"] });
      qc.invalidateQueries({ queryKey: ["admin-agents-summary"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Bulk action failed");
    } finally {
      setActing(false);
    }
  };

  const totalRevenue = revenueData.reduce((s, r) => s + r.revenue, 0);

  return (
    <div className="space-y-4">
      {/* Revenue chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center justify-between">
            <span>Licence fees collected (last 12 months)</span>
            <span className="text-base font-bold">{formatNGN(totalRevenue)}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueData}>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v: number) => formatNGN(v)} />
                <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Upcoming expirations */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            Upcoming expirations (next 30 days) — {expirations.length}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {expirations.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No devices expiring in the next 30 days</p>
          ) : (
            <div className="border rounded-md divide-y max-h-56 overflow-auto">
              {expirations.map((d) => (
                <div key={d.id} className="flex items-center justify-between px-3 py-2 text-sm hover:bg-muted/40 cursor-pointer" onClick={() => onSelectAgent(d.agent_id)}>
                  <div className="min-w-0">
                    <p className="font-mono text-xs truncate">{d.device_id} <span className="text-muted-foreground">— {d.device_name || "Terminal"}</span></p>
                    <p className="text-[11px] text-muted-foreground">{d.business_name} · {d.phone} · {d.agent_code}</p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className={`text-xs font-semibold ${d.days_until_expiry <= 7 ? "text-destructive" : d.days_until_expiry <= 14 ? "text-amber-600" : "text-muted-foreground"}`}>
                      {d.days_until_expiry}d
                    </p>
                    <p className="text-[10px] text-muted-foreground">{d.licence_end}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Devices table with filters + bulk */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">All devices</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="pl-9 h-9" />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All states</SelectItem>
                {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {isSuperAdmin && selected.size > 0 && (
            <div className="rounded-md border bg-muted/40 px-3 py-2 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium">{selected.size} selected</span>
              <Button size="sm" variant="outline" onClick={() => bulk("reactivate")} disabled={acting}>Reactivate</Button>
              <Button size="sm" variant="outline" onClick={() => bulk("suspend")} disabled={acting}>Suspend</Button>
              <Button size="sm" variant="destructive" onClick={() => bulk("expire")} disabled={acting}>Expire</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          )}

          {isLoading ? (
            <p className="text-sm text-muted-foreground py-6">Loading devices…</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center"><Smartphone className="h-6 w-6 mx-auto mb-1 opacity-50" /> No devices match</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                    {isSuperAdmin && (
                      <th className="px-3 py-2 w-8">
                        <Checkbox
                          checked={filtered.length > 0 && selected.size === filtered.length}
                          onCheckedChange={(c) => toggleAll(!!c)}
                          aria-label="Select all"
                        />
                      </th>
                    )}
                    <th className="px-3 py-2 font-medium">Device</th>
                    <th className="px-3 py-2 font-medium">Agent</th>
                    <th className="px-3 py-2 font-medium">State</th>
                    <th className="px-3 py-2 font-medium">Licence end</th>
                    <th className="px-3 py-2 font-medium">Last seen</th>
                    <th className="px-3 py-2 font-medium text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((d) => (
                    <tr key={d.id} className="hover:bg-muted/40">
                      {isSuperAdmin && (
                        <td className="px-3 py-2.5">
                          <Checkbox
                            checked={selected.has(d.id)}
                            onCheckedChange={(c) => toggleOne(d.id, !!c)}
                            aria-label="Select device"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-xs">{d.device_id}</div>
                        <div className="text-[11px] text-muted-foreground">{d.device_name || "Terminal"}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <button className="text-left hover:underline" onClick={() => onSelectAgent(d.agent_id)}>
                          <div>{d.business_name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{d.agent_code}</div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-xs">{d.state || "—"}</td>
                      <td className="px-3 py-2.5 text-xs">{d.licence_end || "—"}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{d.last_seen_at ? new Date(d.last_seen_at).toLocaleDateString() : "—"}</td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge variant="outline" className={`capitalize text-[10px] ${statusBadgeClass(d.effective_status)}`}>{d.effective_status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default DevicesManager;
