import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Zap, CheckCircle, RefreshCw, History } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const AdminScoring = () => {
  const queryClient = useQueryClient();
  const [scoringLog, setScoringLog] = useState<string[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [confirmRescore, setConfirmRescore] = useState<{ id: string; label: string } | null>(null);

  const { data: gameweeks = [], isLoading } = useQuery({
    queryKey: ["admin-gameweeks"],
    queryFn: () => adminFetch("list-gameweeks"),
  });

  const { data: auditLog = [] } = useQuery({
    queryKey: ["admin-scoring-audit"],
    queryFn: () => adminFetch("list-scoring-audit"),
  });

  const closedGws = gameweeks.filter((gw: any) => gw.status === "closed");
  const scoredGws = gameweeks.filter((gw: any) => gw.status === "scored");

  const runScoring = async (gwId: string, force = false) => {
    setRunningId(gwId);
    try {
      const res = await adminFetch("run-scoring", { gameweek_id: gwId, force });
      setScoringLog((prev) => [res.message, ...prev]);
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["admin-gameweeks"] });
      queryClient.invalidateQueries({ queryKey: ["admin-scoring-audit"] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setRunningId(null);
    }
  };

  const recalcGoldenBoot = async () => {
    try {
      const res = await adminFetch("recalc-wc-golden-boot", {});
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["admin-gameweeks"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2 gap-3 flex-wrap">
        <h1 className="text-xl font-bold">Scoring Engine</h1>
        <Button variant="outline" size="sm" onClick={recalcGoldenBoot}>
          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Recalculate Golden Boot bonuses
        </Button>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Scoring uses per-player match stats from the{" "}
        <a href="/admin/stats" className="text-primary underline">Match Stats</a> page and the official
        5Liga rubric. Players without stats count as 0. For WC match days, extra bonuses
        (Man of the Match, Nation advanced, Shootout saves, Golden Boot) apply automatically.
      </p>


      {/* Ready to score */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ready to Score</h2>
        {closedGws.length === 0 ? (
          <p className="text-sm text-muted-foreground">No closed gameweeks ready for scoring.</p>
        ) : (
          <div className="space-y-3">
            {closedGws.map((gw: any) => {
              const isEmpty = !gw.entry_count;
              return (
                <div key={gw.id} className="flex items-center justify-between p-4 rounded-lg border bg-card">
                  <div>
                    <p className="font-medium">GW{gw.gw_number} — {gw.league}</p>
                    <p className="text-sm text-muted-foreground">{gw.entry_count} entries · ₦{gw.revenue.toLocaleString()} revenue</p>
                  </div>
                  <Button
                    onClick={() => runScoring(gw.id)}
                    disabled={runningId === gw.id || isEmpty}
                    title={isEmpty ? "No entries to score" : undefined}
                  >
                    <Zap className="h-4 w-4 mr-1" />
                    {runningId === gw.id ? "Scoring…" : isEmpty ? "No entries" : "Run Scoring"}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Already scored */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Scored Gameweeks</h2>
        {scoredGws.length === 0 ? (
          <p className="text-sm text-muted-foreground">No gameweeks scored yet.</p>
        ) : (
          <div className="space-y-2">
            {scoredGws.map((gw: any) => {
              const label = `GW${gw.gw_number} — ${gw.league}`;
              return (
                <div key={gw.id} className="flex items-center gap-3 p-3 rounded-md border bg-muted/30">
                  <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="text-sm font-medium">{label}</span>
                  <Badge variant="secondary" className="ml-auto">{gw.entry_count} entries</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmRescore({ id: gw.id, label })}
                    disabled={runningId === gw.id}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1 ${runningId === gw.id ? "animate-spin" : ""}`} />
                    {runningId === gw.id ? "Re-scoring…" : "Re-score"}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Scoring Log */}
      {scoringLog.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Scoring Log</h2>
          <div className="bg-accent/30 rounded-lg p-4 space-y-2 font-mono text-xs">
            {scoringLog.map((log, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="text-muted-foreground">[{new Date().toLocaleTimeString()}]</span>
                <span>{log}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit History */}
      <div className="mt-8">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
          <History className="h-4 w-4" />
          Scoring History
        </h2>
        {auditLog.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scoring events recorded yet.</p>
        ) : (
          <div className="rounded-lg border bg-card divide-y">
            {auditLog.map((entry: any) => {
              const isRescore = entry.action === "rescore_gameweek";
              const details = entry.details || {};
              return (
                <div key={entry.id} className="p-3 flex items-start gap-3 text-sm">
                  <Badge variant={isRescore ? "outline" : "secondary"} className="shrink-0">
                    {isRescore ? "Re-scored" : "Scored"}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{entry.gw_label}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {entry.actor_email || "—"} · {details.entries_scored ?? 0} entries
                      {typeof details.players_missing === "number" && details.players_missing > 0
                        ? ` · ${details.players_missing} missing stats`
                        : ""}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap" title={new Date(entry.created_at).toLocaleString()}>
                    {formatDistanceToNow(new Date(entry.created_at), { addSuffix: true })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AlertDialog open={!!confirmRescore} onOpenChange={(o) => !o && setConfirmRescore(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Re-score {confirmRescore?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will wipe all existing scores for this gameweek and recompute them from the latest
              player match stats. Entry totals and ranks will be updated. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmRescore) runScoring(confirmRescore.id, true);
                setConfirmRescore(null);
              }}
            >
              Re-score
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminScoring;
