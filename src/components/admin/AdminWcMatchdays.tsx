import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Plus, Star } from "lucide-react";

const ENTRY_FEE = 100;

const ROUND_TYPES = [
  { value: "group_stage", label: "Group Stage", nationLimit: 2 },
  { value: "r32", label: "Round of 32", nationLimit: 2 },
  { value: "r16", label: "Round of 16", nationLimit: 2 },
  { value: "qf", label: "Quarterfinals", nationLimit: 2 },
  { value: "sf", label: "Semifinals", nationLimit: 3 },
  { value: "final", label: "Final", nationLimit: 3 },
];

const AdminWcMatchdays = () => {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    match_day_number: "",
    match_day_date: "",
    deadline: "",
    round_type: "group_stage",
    nation_limit: 2,
    label: "",
    fixture_summary: "",
    prize_pool: 500000,
    active_nations: [] as string[],
    season: "WC2026",
  });

  const { data: matchdays = [], isLoading } = useQuery({
    queryKey: ["admin-wc-matchdays"],
    queryFn: async () => {
      const { data: gws } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("is_wc", true)
        .order("gw_number", { ascending: false });
      const ids = (gws || []).map((g: any) => g.id);
      if (!ids.length) return [];
      const [{ data: cfgs }, { data: ents }] = await Promise.all([
        supabase.from("wc_match_day_config").select("*").in("gameweek_id", ids),
        supabase.from("entries").select("gameweek_id").in("gameweek_id", ids),
      ]);
      const cfgByGw = new Map((cfgs || []).map((c: any) => [c.gameweek_id, c]));
      const countByGw = new Map<string, number>();
      (ents || []).forEach((e: any) => {
        countByGw.set(e.gameweek_id, (countByGw.get(e.gameweek_id) || 0) + 1);
      });
      return (gws || []).map((g: any) => ({
        ...g,
        config: cfgByGw.get(g.id),
        entry_count: countByGw.get(g.id) || 0,
      }));
    },
  });

  const { data: nations = [] } = useQuery({
    queryKey: ["admin-nations"],
    queryFn: async () => {
      const { data } = await supabase.from("nations").select("*").order("name");
      return data || [];
    },
  });

  const nextMdNumber = useMemo(() => {
    const max = matchdays.reduce((m: number, x: any) => Math.max(m, x.gw_number || 0), 0);
    return max + 1;
  }, [matchdays]);

  const openCreate = () => {
    setForm((f) => ({ ...f, match_day_number: String(nextMdNumber) }));
    setShowCreate(true);
  };

  const handleRoundChange = (v: string) => {
    const r = ROUND_TYPES.find((x) => x.value === v);
    setForm({ ...form, round_type: v, nation_limit: r?.nationLimit ?? 2 });
  };

  const toggleNation = (id: string) => {
    setForm((f) => ({
      ...f,
      active_nations: f.active_nations.includes(id)
        ? f.active_nations.filter((x) => x !== id)
        : [...f.active_nations, id],
    }));
  };

  const handleCreate = async () => {
    try {
      const gwNum = parseInt(form.match_day_number);
      if (!gwNum || !form.match_day_date || !form.deadline) {
        toast.error("Match day number, date, and deadline required");
        return;
      }
      const { data: gw, error: gwErr } = await supabase
        .from("gameweeks")
        .insert({
          league: "WC2026",
          gw_number: gwNum,
          deadline: new Date(form.deadline).toISOString(),
          season: form.season,
          status: "open",
          is_wc: true,
          match_day_date: form.match_day_date,
          round_type: form.round_type,
          nation_limit: form.nation_limit,
        })
        .select()
        .single();
      if (gwErr) throw gwErr;

      const { error: cfgErr } = await supabase.from("wc_match_day_config").insert({
        gameweek_id: gw.id,
        match_day_number: gwNum,
        match_day_label: form.label || `Match Day ${gwNum}`,
        nation_limit: form.nation_limit,
        active_nations: form.active_nations,
        fixture_summary: form.fixture_summary,
        prize_pool: form.prize_pool,
      });
      if (cfgErr) throw cfgErr;

      toast.success("Match day created");
      setShowCreate(false);
      setForm({
        match_day_number: "",
        match_day_date: "",
        deadline: "",
        round_type: "group_stage",
        nation_limit: 2,
        label: "",
        fixture_summary: "",
        prize_pool: 500000,
        active_nations: [],
        season: "WC2026",
      });
      qc.invalidateQueries({ queryKey: ["admin-wc-matchdays"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      const { error } = await supabase.from("gameweeks").update({ status }).eq("id", id);
      if (error) throw error;
      toast.success(`Match day ${status}`);
      qc.invalidateQueries({ queryKey: ["admin-wc-matchdays"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <Star className="h-5 w-5 text-amber-500" />
          <h1 className="text-xl font-bold">WC Match Day Management</h1>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1" /> Create Match Day
        </Button>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-medium">MD#</th>
                <th className="text-left px-4 py-3 font-medium">Date</th>
                <th className="text-left px-4 py-3 font-medium">Label</th>
                <th className="text-left px-4 py-3 font-medium">Round</th>
                <th className="text-right px-4 py-3 font-medium">Nation Lim</th>
                <th className="text-left px-4 py-3 font-medium">Fixtures</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-right px-4 py-3 font-medium">Entries</th>
                <th className="text-right px-4 py-3 font-medium">Revenue</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : matchdays.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">No match days yet</td></tr>
              ) : matchdays.map((m: any) => (
                <tr key={m.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">MD{m.gw_number}</td>
                  <td className="px-4 py-3 text-muted-foreground">{m.match_day_date || "—"}</td>
                  <td className="px-4 py-3">{m.config?.match_day_label || "—"}</td>
                  <td className="px-4 py-3"><Badge variant="outline">{m.round_type || "—"}</Badge></td>
                  <td className="px-4 py-3 text-right">{m.nation_limit ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground max-w-[240px] truncate">{m.config?.fixture_summary || "—"}</td>
                  <td className="px-4 py-3">
                    <Badge variant={m.status === "open" ? "default" : m.status === "scored" ? "secondary" : "outline"}>{m.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">{m.entry_count.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">₦{(m.entry_count * ENTRY_FEE).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right space-x-1">
                    {m.status === "closed" && <Button size="sm" variant="ghost" onClick={() => updateStatus(m.id, "open")}>Open</Button>}
                    {m.status === "open" && <Button size="sm" variant="ghost" onClick={() => updateStatus(m.id, "closed")}>Close</Button>}
                    {m.status === "closed" && <Button size="sm" variant="ghost" onClick={() => updateStatus(m.id, "scored")}>Score</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Create WC Match Day</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Match Day #</Label>
                <Input type="number" value={form.match_day_number} onChange={(e) => setForm({ ...form, match_day_number: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input type="date" value={form.match_day_date} onChange={(e) => setForm({ ...form, match_day_date: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Deadline (entries close)</Label>
              <Input type="datetime-local" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Round Type</Label>
                <Select value={form.round_type} onValueChange={handleRoundChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROUND_TYPES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Nation Limit</Label>
                <Input type="number" min={1} max={5} value={form.nation_limit} onChange={(e) => setForm({ ...form, nation_limit: parseInt(e.target.value) || 1 })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Label</Label>
              <Input placeholder="e.g. Day 3 — Group B & D" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Fixture Summary</Label>
              <Textarea rows={2} placeholder="Brazil vs Serbia · France vs Australia · +6 more" value={form.fixture_summary} onChange={(e) => setForm({ ...form, fixture_summary: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Prize Pool (₦)</Label>
              <Input type="number" value={form.prize_pool} onChange={(e) => setForm({ ...form, prize_pool: parseInt(e.target.value) || 0 })} />
            </div>
            <div className="space-y-1.5">
              <Label>Active Nations ({form.active_nations.length} selected)</Label>
              <div className="border rounded-md p-2 max-h-48 overflow-y-auto grid grid-cols-2 gap-1">
                {nations.map((n: any) => (
                  <label key={n.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-muted text-sm cursor-pointer">
                    <Checkbox checked={form.active_nations.includes(n.id)} onCheckedChange={() => toggleNation(n.id)} />
                    <span>{n.flag_emoji} {n.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <Button className="w-full" onClick={handleCreate}>Create Match Day</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminWcMatchdays;
