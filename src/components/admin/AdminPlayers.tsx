import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PositionBadge from "@/components/play/PositionBadge";
import { toast } from "sonner";
import { Plus, Upload, Search } from "lucide-react";

const AdminPlayers = () => {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [search, setSearch] = useState("");
  const [leagueFilter, setLeagueFilter] = useState("All");
  const [form, setForm] = useState({ name: "", club: "", position: "MID", league: "EPL", opta_id: "" });
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: players = [], isLoading } = useQuery({
    queryKey: ["admin-players"],
    queryFn: () => adminFetch("list-players"),
  });

  const filtered = players.filter((p: any) => {
    if (leagueFilter !== "All" && p.league !== leagueFilter) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) && !p.club.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleAdd = async () => {
    try {
      await adminFetch("add-player", form);
      toast.success("Player added");
      setShowAdd(false);
      queryClient.invalidateQueries({ queryKey: ["admin-players"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const togglePlayer = async (id: string, is_active: boolean) => {
    try {
      await adminFetch("toggle-player", { id, is_active });
      queryClient.invalidateQueries({ queryKey: ["admin-players"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const bulkToggle = async (club: string, is_active: boolean) => {
    try {
      await adminFetch("bulk-toggle-players", { club, is_active });
      toast.success(`${club} players ${is_active ? "enabled" : "disabled"}`);
      queryClient.invalidateQueries({ queryKey: ["admin-players"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleImport = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split("\n").filter((l) => l.trim());
    if (lines.length < 2) { toast.error("CSV must have header + data rows"); return; }

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const playersToImport = lines.slice(1).map((line) => {
      const vals = line.split(",").map((v) => v.trim());
      const obj: any = {};
      headers.forEach((h, i) => { obj[h] = vals[i]; });
      return {
        name: obj.name,
        club: obj.club,
        position: obj.position,
        league: obj.league,
        opta_id: obj.opta_id || null,
      };
    }).filter((p) => p.name && p.club && p.position && p.league);

    try {
      const res = await adminFetch("import-players", { players: playersToImport });
      toast.success(`${res.imported} players imported`);
      setShowImport(false);
      queryClient.invalidateQueries({ queryKey: ["admin-players"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const clubs = [...new Set(players.map((p: any) => p.club))].sort();

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-xl font-bold">Players / Squads</h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4 mr-1" /> Import CSV
          </Button>
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4 mr-1" /> Add Player
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search name or club…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={leagueFilter} onValueChange={setLeagueFilter}>
          <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Leagues</SelectItem>
            <SelectItem value="EPL">EPL</SelectItem>
            <SelectItem value="La Liga">La Liga</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Bulk club toggles */}
      {clubs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {clubs.map((club: string) => (
            <div key={club} className="flex items-center gap-1">
              <Button size="sm" variant="ghost" className="text-xs h-7 px-2" onClick={() => bulkToggle(club, true)}>
                ✓ {club}
              </Button>
              <Button size="sm" variant="ghost" className="text-xs h-7 px-1 text-muted-foreground" onClick={() => bulkToggle(club, false)}>
                ✕
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-medium">Name</th>
                <th className="text-left px-4 py-3 font-medium">Club</th>
                <th className="text-left px-4 py-3 font-medium">Position</th>
                <th className="text-left px-4 py-3 font-medium">League</th>
                <th className="text-center px-4 py-3 font-medium">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : filtered.map((p: any) => (
                <tr key={p.id} className={`hover:bg-muted/30 ${!p.is_active ? "opacity-50" : ""}`}>
                  <td className="px-4 py-3 font-medium">{p.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{p.club}</td>
                  <td className="px-4 py-3"><PositionBadge position={p.position} /></td>
                  <td className="px-4 py-3">{p.league}</td>
                  <td className="px-4 py-3 text-center">
                    <Switch checked={p.is_active} onCheckedChange={(v) => togglePlayer(p.id, v)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 text-xs text-muted-foreground border-t">
          {filtered.length} players
        </div>
      </div>

      {/* Add Player Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add Player</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Club</Label><Input value={form.club} onChange={(e) => setForm({ ...form, club: e.target.value })} /></div>
            <div className="space-y-2">
              <Label>Position</Label>
              <Select value={form.position} onValueChange={(v) => setForm({ ...form, position: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["GK", "DEF", "MID", "FWD"].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>League</Label>
              <Select value={form.league} onValueChange={(v) => setForm({ ...form, league: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="EPL">EPL</SelectItem>
                  <SelectItem value="La Liga">La Liga</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Opta ID (optional)</Label><Input value={form.opta_id} onChange={(e) => setForm({ ...form, opta_id: e.target.value })} /></div>
            <Button className="w-full" onClick={handleAdd}>Add Player</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Import CSV Dialog */}
      <Dialog open={showImport} onOpenChange={setShowImport}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Import Players from CSV</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground mb-2">
            CSV must have columns: <span className="font-mono text-xs">name, club, position, league, opta_id</span>
          </p>
          <a href="/sample-players.csv" download className="text-sm text-primary underline mb-4 inline-block">
            Download sample CSV
          </a>
          <input ref={fileRef} type="file" accept=".csv" className="block w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90" />
          <Button className="w-full mt-4" onClick={handleImport}>Import</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminPlayers;
