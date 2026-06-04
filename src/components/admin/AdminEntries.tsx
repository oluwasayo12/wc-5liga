import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import PositionBadge from "@/components/play/PositionBadge";
import { Download, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";

interface EntryRow {
  id: string;
  ticket_number: string | null;
  user_id: string;
  gameweek_id: string;
  players: any[];
  total_points: number | null;
  rank: number | null;
  created_at: string;
  league: string;
  gw_number: number;
  gw_status: string;
  display_name: string;
  phone: string | null;
  is_suspended: boolean;
  suspicious?: boolean;
}

function maskPhone(phone: string | null) {
  if (!phone) return "—";
  if (phone.length < 8) return phone;
  return phone.slice(0, 7) + "****" + phone.slice(-2);
}

const AdminEntries = () => {
  const [league, setLeague] = useState<string>("all");
  const [gwFilter, setGwFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [ticket, setTicket] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["all-gameweeks-admin"],
    queryFn: async () => {
      const { data } = await supabase.from("gameweeks").select("*").order("gw_number", { ascending: false });
      return data || [];
    },
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["admin-entries", gwFilter, league, search, ticket],
    queryFn: async () => {
      const params = new URLSearchParams({ action: "list-entries" });
      if (gwFilter !== "all") params.set("gameweek_id", gwFilter);
      if (league !== "all") params.set("league", league);
      if (search) params.set("search", search);
      if (ticket) params.set("ticket", ticket);
      const res = await supabase.functions.invoke(`admin?${params}`, {});
      return (res.data || []) as EntryRow[];
    },
  });

  const handleExport = () => {
    const headers = ["Ticket", "User", "Phone", "League", "GW", "Players", "Score", "Rank", "Submitted"];
    const rows = entries.map((e) => {
      const playersSummary = (Array.isArray(e.players) ? e.players : []).map((p: any) => `${p.name} (${p.position})`).join("; ");
      return [
        e.ticket_number || "", e.display_name, maskPhone(e.phone), e.league || "",
        e.gw_number || "", playersSummary, e.total_points ?? "", e.rank ?? "",
        new Date(e.created_at).toLocaleString(),
      ].join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `entries-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV downloaded");
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <h1 className="text-xl font-bold">Entries</h1>
        <Button variant="outline" size="sm" onClick={handleExport} disabled={entries.length === 0}>
          <Download className="h-4 w-4 mr-1" /> Export CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <Select value={league} onValueChange={setLeague}>
          <SelectTrigger className="w-[130px]"><SelectValue placeholder="League" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Leagues</SelectItem>
            <SelectItem value="EPL">EPL</SelectItem>
            <SelectItem value="La Liga">La Liga</SelectItem>
          </SelectContent>
        </Select>
        <Select value={gwFilter} onValueChange={setGwFilter}>
          <SelectTrigger className="w-[180px]"><SelectValue placeholder="Gameweek" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Gameweeks</SelectItem>
            {gameweeks.map((gw: any) => (
              <SelectItem key={gw.id} value={gw.id}>GW{gw.gw_number} — {gw.league}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input placeholder="Search user..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-[180px]" />
        <Input placeholder="Ticket #..." value={ticket} onChange={(e) => setTicket(e.target.value)} className="w-[180px]" />
      </div>

      <div className="text-xs text-muted-foreground mb-2">{entries.length} entries</div>

      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-3 py-2 font-medium">Ticket</th>
                <th className="text-left px-3 py-2 font-medium">User</th>
                <th className="text-left px-3 py-2 font-medium">League</th>
                <th className="text-left px-3 py-2 font-medium">GW</th>
                <th className="text-left px-3 py-2 font-medium">Players</th>
                <th className="text-right px-3 py-2 font-medium">Score</th>
                <th className="text-right px-3 py-2 font-medium">Rank</th>
                <th className="text-left px-3 py-2 font-medium">Submitted</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : entries.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">No entries found</td></tr>
              ) : entries.map((e) => {
                const players = Array.isArray(e.players) ? e.players : [];
                const isOpen = expanded === e.id;
                return (
                  <tr key={e.id} className={`hover:bg-muted/30 ${e.suspicious ? "bg-amber-500/10" : ""}`}>
                    <td className="px-3 py-2 font-mono text-xs">
                      {e.suspicious && <AlertTriangle className="h-3 w-3 text-amber-500 inline mr-1" />}
                      {e.ticket_number || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{e.display_name}</span>
                      <span className="block text-xs text-muted-foreground">{maskPhone(e.phone)}</span>
                      {e.is_suspended && <Badge variant="destructive" className="text-[10px] px-1">Suspended</Badge>}
                    </td>
                    <td className="px-3 py-2">{e.league || "—"}</td>
                    <td className="px-3 py-2">GW{e.gw_number}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1 flex-wrap">
                        {players.slice(0, 5).map((p: any, i: number) => (
                          <span key={i} className="text-xs bg-muted rounded px-1">{p.name?.split(" ").pop()}</span>
                        ))}
                      </div>
                      {isOpen && (
                        <div className="mt-2 space-y-1">
                          {players.map((p: any, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-xs">
                              <PositionBadge position={p.position} />
                              <span>{p.name}</span>
                              <span className="text-muted-foreground">({p.club})</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-bold">{e.total_points ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{e.rank ? `#${e.rank}` : "—"}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleDateString()}</td>
                    <td className="px-3 py-2">
                      <button onClick={() => setExpanded(isOpen ? null : e.id)} className="text-muted-foreground hover:text-foreground">
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdminEntries;
