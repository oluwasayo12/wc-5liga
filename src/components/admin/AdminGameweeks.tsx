import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus } from "lucide-react";

const AdminGameweeks = () => {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ league: "EPL", gw_number: "", deadline: "", season: "2025/26" });

  const { data: gameweeks = [], isLoading } = useQuery({
    queryKey: ["admin-gameweeks"],
    queryFn: () => adminFetch("list-gameweeks"),
  });

  const handleCreate = async () => {
    try {
      await adminFetch("create-gameweek", {
        league: form.league,
        gw_number: parseInt(form.gw_number),
        deadline: new Date(form.deadline).toISOString(),
        season: form.season,
      });
      toast.success("Gameweek created");
      setShowCreate(false);
      queryClient.invalidateQueries({ queryKey: ["admin-gameweeks"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await adminFetch("update-gameweek-status", { id, status });
      toast.success(`Gameweek ${status}`);
      queryClient.invalidateQueries({ queryKey: ["admin-gameweeks"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold">Gameweek Management</h1>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4 mr-1" /> Create Gameweek
        </Button>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-medium">GW</th>
                <th className="text-left px-4 py-3 font-medium">League</th>
                <th className="text-left px-4 py-3 font-medium">Deadline</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-right px-4 py-3 font-medium">Entries</th>
                <th className="text-right px-4 py-3 font-medium">Revenue</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : gameweeks.map((gw: any) => (
                <tr key={gw.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">GW{gw.gw_number}</td>
                  <td className="px-4 py-3">{gw.league}</td>
                  <td className="px-4 py-3 text-muted-foreground">{new Date(gw.deadline).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    <Badge variant={gw.status === "open" ? "default" : gw.status === "scored" ? "secondary" : "outline"}>
                      {gw.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">{gw.entry_count.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">₦{gw.revenue.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right space-x-1">
                    {gw.status === "closed" && (
                      <Button size="sm" variant="ghost" onClick={() => updateStatus(gw.id, "open")}>Open</Button>
                    )}
                    {gw.status === "open" && (
                      <Button size="sm" variant="ghost" onClick={() => updateStatus(gw.id, "closed")}>Close</Button>
                    )}
                    {gw.status === "closed" && (
                      <Button size="sm" variant="ghost" onClick={() => updateStatus(gw.id, "scored")}>Mark Scored</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Create Gameweek</DialogTitle></DialogHeader>
          <div className="space-y-4">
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
            <div className="space-y-2">
              <Label>GW Number</Label>
              <Input type="number" value={form.gw_number} onChange={(e) => setForm({ ...form, gw_number: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Deadline</Label>
              <Input type="datetime-local" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Season</Label>
              <Input value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} />
            </div>
            <Button className="w-full" onClick={handleCreate}>Create</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminGameweeks;
