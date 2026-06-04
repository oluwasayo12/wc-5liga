import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Star } from "lucide-react";

const ROUNDS = ["group_stage", "r32", "r16", "qf", "sf", "final"];

const AdminWcNations = () => {
  const qc = useQueryClient();
  const [pending, setPending] = useState<{ nation: any; round: string } | null>(null);

  const { data: nations = [], isLoading } = useQuery({
    queryKey: ["admin-nations-full"],
    queryFn: async () => {
      const { data } = await supabase.from("nations").select("*").order("group_name").order("name");
      return data || [];
    },
  });

  const grouped = useMemo(() => {
    const g: Record<string, any[]> = {};
    nations.forEach((n: any) => {
      const k = n.group_name || "—";
      (g[k] = g[k] || []).push(n);
    });
    return g;
  }, [nations]);

  const eliminate = async (nation: any, round: string) => {
    try {
      const { error } = await supabase
        .from("nations")
        .update({ is_eliminated: true, eliminated_at_round: round, eliminated_at: new Date().toISOString() })
        .eq("id", nation.id);
      if (error) throw error;
      // Deactivate players for that nation
      await supabase.from("players").update({ is_active: false, is_eliminated: true, eliminated_at_round: round }).eq("nationality", nation.name);
      toast.success(`${nation.name} eliminated at ${round}`);
      qc.invalidateQueries({ queryKey: ["admin-nations-full"] });
      setPending(null);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const reinstate = async (nation: any) => {
    try {
      const { error } = await supabase
        .from("nations")
        .update({ is_eliminated: false, eliminated_at_round: null, eliminated_at: null })
        .eq("id", nation.id);
      if (error) throw error;
      await supabase.from("players").update({ is_active: true, is_eliminated: false, eliminated_at_round: null }).eq("nationality", nation.name);
      toast.success(`${nation.name} reinstated`);
      qc.invalidateQueries({ queryKey: ["admin-nations-full"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <Star className="h-5 w-5 text-amber-500" />
        <h1 className="text-xl font-bold">WC Nation Management</h1>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-medium">Flag</th>
                <th className="text-left px-4 py-3 font-medium">Name</th>
                <th className="text-left px-4 py-3 font-medium">FIFA</th>
                <th className="text-left px-4 py-3 font-medium">Group</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-left px-4 py-3 font-medium">Eliminated at</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : Object.keys(grouped).sort().flatMap((groupKey) => [
                <tr key={`g-${groupKey}`} className="bg-muted/30">
                  <td colSpan={7} className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Group {groupKey}</td>
                </tr>,
                ...grouped[groupKey].map((n: any) => (
                  <tr key={n.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-xl">{n.flag_emoji}</td>
                    <td className="px-4 py-3 font-medium">{n.name}</td>
                    <td className="px-4 py-3 font-mono text-xs">{n.fifa_code}</td>
                    <td className="px-4 py-3">{n.group_name || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge variant={n.is_eliminated ? "destructive" : "default"}>
                        {n.is_eliminated ? "Eliminated" : "Active"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{n.eliminated_at_round || "—"}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {!n.is_eliminated ? (
                        <div className="inline-flex items-center gap-2">
                          <Select onValueChange={(round) => setPending({ nation: n, round })}>
                            <SelectTrigger className="h-7 text-xs w-[160px]"><SelectValue placeholder="Mark eliminated" /></SelectTrigger>
                            <SelectContent>
                              {ROUNDS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => reinstate(n)}>Reinstate</Button>
                      )}
                    </td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      </div>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminate {pending?.nation?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark {pending?.nation?.flag_emoji} {pending?.nation?.name} as eliminated at <b>{pending?.round}</b> and deactivate all its players for future match days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => pending && eliminate(pending.nation, pending.round)}>
              Confirm eliminate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminWcNations;
