import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAgent } from "@/hooks/use-agent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { ChevronDown, ChevronRight, Download, FileText, Search, X, CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { prizeForRank, formatNGN, maskPhone } from "@/lib/prizes";

type EntryRow = {
  id: string;
  ticket_number: string | null;
  customer_phone: string | null;
  total_points: number | null;
  rank: number | null;
  created_at: string;
  device_id: string | null;
  players: unknown;
  agent_devices: { device_id: string; device_name: string | null } | null;
  gameweeks: { id: string; league: string; gw_number: number; status: string } | null;
};

type Player = { id?: string; name: string; club: string; position: string };

const STATUS_BADGE = (e: EntryRow) => {
  const status = e.gameweeks?.status;
  if (status !== "scored") return <Badge variant="outline" className="text-xs">Pending</Badge>;
  if (e.rank && e.rank <= 30) return <Badge className="text-xs bg-primary text-primary-foreground">Won</Badge>;
  return <Badge variant="secondary" className="text-xs">Scored</Badge>;
};

const POSITION_ORDER: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

const csvEscape = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const downloadCsv = (filename: string, rows: string[][]) => {
  const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
};

const AgentEntries = () => {
  const { data: agent } = useAgent();
  const agentId = agent?.id;

  // Filters
  const [league, setLeague] = useState<"all" | "EPL" | "La Liga">("all");
  const [gwFilter, setGwFilter] = useState<string>("all");
  const [deviceFilter, setDeviceFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [phoneSearch, setPhoneSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  // Pricing for revenue calc
  const { data: pricing } = useQuery({
    queryKey: ["agent-pricing"],
    queryFn: async () => {
      const { data } = await supabase.from("agent_pricing").select("entry_cost").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
  });
  const entryCost = pricing?.entry_cost ?? 100;

  // Devices for filter
  const { data: devices = [] } = useQuery({
    queryKey: ["agent-devices-list", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data } = await supabase.from("agent_devices").select("id, device_id, device_name").eq("agent_id", agentId!).order("created_at");
      return data || [];
    },
  });

  // Gameweeks for filter (only ones the agent has used)
  const { data: gameweeks = [] } = useQuery({
    queryKey: ["agent-gws-used", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entries")
        .select("gameweek_id, gameweeks!inner(id, league, gw_number)")
        .eq("agent_id", agentId!)
        .limit(1000);
      const seen = new Map<string, { id: string; league: string; gw_number: number }>();
      for (const r of data || []) {
        const gw = (r as { gameweeks: { id: string; league: string; gw_number: number } }).gameweeks;
        if (gw && !seen.has(gw.id)) seen.set(gw.id, gw);
      }
      return Array.from(seen.values()).sort((a, b) => b.gw_number - a.gw_number);
    },
  });

  // Filtered entries query
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["agent-entries-list", agentId, league, gwFilter, deviceFilter, dateFrom?.toISOString(), dateTo?.toISOString(), phoneSearch],
    enabled: !!agentId,
    queryFn: async () => {
      let q = supabase
        .from("entries")
        .select("id, ticket_number, customer_phone, total_points, rank, created_at, device_id, players, agent_devices(device_id, device_name), gameweeks!inner(id, league, gw_number, status)")
        .eq("agent_id", agentId!);

      if (gwFilter !== "all") q = q.eq("gameweek_id", gwFilter);
      if (league !== "all") q = q.eq("gameweeks.league", league);
      if (deviceFilter !== "all") q = q.eq("device_id", deviceFilter);
      if (dateFrom) q = q.gte("created_at", dateFrom.toISOString());
      if (dateTo) {
        const end = new Date(dateTo); end.setHours(23, 59, 59, 999);
        q = q.lte("created_at", end.toISOString());
      }
      if (phoneSearch.trim()) {
        const digits = phoneSearch.replace(/\D/g, "");
        if (digits.length >= 4) q = q.ilike("customer_phone", `%${digits}%`);
      }

      const { data } = await q.order("created_at", { ascending: false }).limit(500);
      return (data || []) as unknown as EntryRow[];
    },
  });

  const summary = useMemo(() => {
    const total = entries.length;
    const winners = entries.filter((e) => e.rank && e.rank <= 30).length;
    return { total, revenue: total * entryCost, winners };
  }, [entries, entryCost]);

  const handleExport = () => {
    const header = ["Ticket", "Customer phone", "Device", "League", "GW", "Submitted at", "Points", "Rank", "Prize", "Status"];
    const rows = entries.map((e) => {
      const status = e.gameweeks?.status;
      const statusLabel = status !== "scored" ? "Pending" : (e.rank && e.rank <= 30 ? "Won" : "Scored");
      const dev = e.agent_devices ? `${e.agent_devices.device_name || ""} ${e.agent_devices.device_id}`.trim() : "";
      return [
        e.ticket_number || "",
        e.customer_phone || "",
        dev,
        e.gameweeks?.league || "",
        e.gameweeks ? `GW${e.gameweeks.gw_number}` : "",
        new Date(e.created_at).toLocaleString(),
        status === "scored" ? String(e.total_points ?? 0) : "",
        e.rank != null ? String(e.rank) : "",
        e.rank && e.rank <= 30 ? String(prizeForRank(e.rank)) : "",
        statusLabel,
      ];
    });
    downloadCsv(`5liga-entries-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
  };

  const clearFilters = () => {
    setLeague("all"); setGwFilter("all"); setDeviceFilter("all");
    setDateFrom(undefined); setDateTo(undefined); setPhoneSearch("");
  };

  const hasFilters = league !== "all" || gwFilter !== "all" || deviceFilter !== "all" || dateFrom || dateTo || phoneSearch;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Entries</h1>
          <p className="text-muted-foreground text-sm">All tickets you've processed</p>
        </div>
        <Button variant="outline" onClick={handleExport} disabled={entries.length === 0} className="min-h-[40px]">
          <Download className="h-4 w-4 mr-1" /> Download CSV
        </Button>
      </div>

      {/* Customer lookup */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Input
              placeholder="Look up a customer — enter their phone number"
              value={phoneSearch}
              onChange={(e) => setPhoneSearch(e.target.value)}
              className="h-10"
              inputMode="numeric"
            />
            {phoneSearch && (
              <Button variant="ghost" size="sm" onClick={() => setPhoneSearch("")} className="min-h-[40px]">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-muted-foreground uppercase mb-1 block">League</label>
              <Select value={league} onValueChange={(v) => setLeague(v as typeof league)}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="EPL">EPL</SelectItem>
                  <SelectItem value="La Liga">La Liga</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground uppercase mb-1 block">Gameweek</label>
              <Select value={gwFilter} onValueChange={setGwFilter}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All gameweeks</SelectItem>
                  {gameweeks.map((gw) => (
                    <SelectItem key={gw.id} value={gw.id}>{gw.league} GW{gw.gw_number}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground uppercase mb-1 block">Device</label>
              <Select value={deviceFilter} onValueChange={setDeviceFilter}>
                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All devices</SelectItem>
                  {devices.map((d: { id: string; device_id: string; device_name: string | null }) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.device_name ? `${d.device_name} — ${d.device_id}` : d.device_id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground uppercase mb-1 block">Date range</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full h-10 justify-start text-left font-normal", !dateFrom && !dateTo && "text-muted-foreground")}>
                    <CalendarIcon className="h-4 w-4 mr-2" />
                    {dateFrom && dateTo ? `${format(dateFrom, "d MMM")} – ${format(dateTo, "d MMM")}` : dateFrom ? `From ${format(dateFrom, "d MMM")}` : dateTo ? `Until ${format(dateTo, "d MMM")}` : "Any date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="range"
                    selected={{ from: dateFrom, to: dateTo }}
                    onSelect={(r) => { setDateFrom(r?.from); setDateTo(r?.to); }}
                    numberOfMonths={1}
                    className={cn("p-3 pointer-events-auto")}
                  />
                  {(dateFrom || dateTo) && (
                    <div className="p-2 border-t flex justify-end">
                      <Button size="sm" variant="ghost" onClick={() => { setDateFrom(undefined); setDateTo(undefined); }}>Clear</Button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {hasFilters && (
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="ghost" onClick={clearFilters} className="text-xs">
                <X className="h-3 w-3 mr-1" /> Clear all filters
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary strip */}
      <div className="rounded-md border bg-muted/30 px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
        <span><strong>{summary.total}</strong> entries</span>
        <span>Total revenue: <strong>{formatNGN(summary.revenue)}</strong></span>
        <span>Prize winners: <strong className="text-primary">{summary.winners}</strong></span>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Entries</CardTitle></CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-6">Loading…</p>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              <FileText className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>No entries match your filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-sm min-w-[920px]">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                    <th className="px-2 py-2 font-medium w-6"></th>
                    <th className="px-2 py-2 font-medium">Ticket</th>
                    <th className="px-2 py-2 font-medium">Customer</th>
                    <th className="px-2 py-2 font-medium">Device</th>
                    <th className="px-2 py-2 font-medium">League / GW</th>
                    <th className="px-2 py-2 font-medium">Submitted</th>
                    <th className="px-2 py-2 font-medium text-right">Points</th>
                    <th className="px-2 py-2 font-medium text-right">Rank</th>
                    <th className="px-2 py-2 font-medium text-right">Prize</th>
                    <th className="px-2 py-2 font-medium text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {entries.map((e) => {
                    const isOpen = expanded === e.id;
                    const scored = e.gameweeks?.status === "scored";
                    const prize = e.rank && e.rank <= 30 ? prizeForRank(e.rank) : 0;
                    const dev = e.agent_devices ? (e.agent_devices.device_name ? `${e.agent_devices.device_name} — ${e.agent_devices.device_id}` : e.agent_devices.device_id) : "—";
                    const players = Array.isArray(e.players) ? (e.players as Player[]) : [];
                    const sortedPlayers = [...players].sort((a, b) => (POSITION_ORDER[a.position] ?? 9) - (POSITION_ORDER[b.position] ?? 9));
                    const isWinner = e.rank && e.rank <= 30;
                    return (
                      <>
                        <tr
                          key={e.id}
                          className={cn("cursor-pointer hover:bg-muted/40", isWinner && "bg-primary/5")}
                          onClick={() => setExpanded(isOpen ? null : e.id)}
                        >
                          <td className="px-2 py-2">
                            {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </td>
                          <td className="px-2 py-2 font-mono text-xs">{e.ticket_number || "—"}</td>
                          <td className="px-2 py-2 font-mono text-xs">{maskPhone(e.customer_phone)}</td>
                          <td className="px-2 py-2 text-xs">{dev}</td>
                          <td className="px-2 py-2 text-xs">{e.gameweeks?.league} GW{e.gameweeks?.gw_number}</td>
                          <td className="px-2 py-2 text-xs whitespace-nowrap">
                            {new Date(e.created_at).toLocaleDateString()} {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">{scored ? (e.total_points ?? 0) : <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-2 py-2 text-right text-xs">{e.rank ? `#${e.rank}` : <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-2 py-2 text-right text-xs font-semibold text-primary">{prize > 0 ? formatNGN(prize) : <span className="text-muted-foreground font-normal">—</span>}</td>
                          <td className="px-2 py-2 text-center">{STATUS_BADGE(e)}</td>
                        </tr>
                        {isOpen && (
                          <tr key={`${e.id}-detail`} className="bg-muted/20">
                            <td></td>
                            <td colSpan={9} className="px-2 py-3">
                              <div className="space-y-2">
                                <p className="text-xs font-semibold text-muted-foreground uppercase">Team selection</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                                  {sortedPlayers.map((p, idx) => (
                                    <div key={`${p.id ?? p.name}-${idx}`} className="rounded-md border bg-background px-2.5 py-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <Badge variant="outline" className="text-[10px] font-mono">{p.position}</Badge>
                                        {scored && <span className="text-xs font-bold">— pts</span>}
                                      </div>
                                      <p className="text-sm font-medium mt-1 truncate">{p.name}</p>
                                      <p className="text-xs text-muted-foreground truncate">{p.club}</p>
                                    </div>
                                  ))}
                                </div>
                                {!scored && (
                                  <p className="text-[11px] text-muted-foreground">Per-player breakdown will appear here once GW{e.gameweeks?.gw_number} is scored.</p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AgentEntries;
