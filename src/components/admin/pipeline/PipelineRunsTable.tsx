import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface Props {
  autoRefresh: boolean;
}

interface RunRow {
  id: string;
  run_type: string;
  league: string | null;
  gameweek: number | null;
  match_id: string | null;
  status: string;
  sources_attempted: unknown;
  sources_succeeded: unknown;
  players_updated: number;
  entries_scored: number;
  duration_ms: number | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  failed: "bg-destructive/15 text-destructive border-destructive/30",
  partial: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  running: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30 animate-pulse",
};

function asArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  return [];
}

const PipelineRunsTable = ({ autoRefresh }: Props) => {
  const [selected, setSelected] = useState<RunRow | null>(null);

  const { data: runs = [], isLoading } = useQuery<RunRow[]>({
    queryKey: ["pipeline-runs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pipeline_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as RunRow[];
    },
    refetchInterval: autoRefresh ? 30_000 : false,
  });

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Pipeline runs</CardTitle>
          {autoRefresh && (
            <Badge variant="outline" className="gap-1.5 text-xs">
              <Loader2 className="h-3 w-3 animate-spin" /> Auto-refresh 30s
            </Badge>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-y text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Time</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-left px-3 py-2 font-medium">League</th>
                  <th className="text-left px-3 py-2 font-medium">GW</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                  <th className="text-left px-3 py-2 font-medium">Sources</th>
                  <th className="text-right px-3 py-2 font-medium">Players</th>
                  <th className="text-right px-3 py-2 font-medium">Entries</th>
                  <th className="text-right px-3 py-2 font-medium">Duration</th>
                  <th className="text-left px-3 py-2 font-medium">Error</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="text-center py-6 text-muted-foreground">
                      Loading…
                    </td>
                  </tr>
                ) : runs.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-6 text-muted-foreground">
                      No pipeline runs recorded yet.
                    </td>
                  </tr>
                ) : (
                  runs.map((r) => {
                    const attempted = asArray(r.sources_attempted);
                    const succeeded = asArray(r.sources_succeeded);
                    return (
                      <tr
                        key={r.id}
                        className="border-b last:border-b-0 hover:bg-muted/40 cursor-pointer"
                        onClick={() => setSelected(r)}
                      >
                        <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(r.started_at), { addSuffix: true })}
                        </td>
                        <td className="px-3 py-2 font-medium">{r.run_type}</td>
                        <td className="px-3 py-2">{r.league ?? "—"}</td>
                        <td className="px-3 py-2">{r.gameweek ?? "—"}</td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className={STATUS_STYLES[r.status] ?? ""}>
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {attempted.length === 0 ? (
                              <span className="text-xs text-muted-foreground">—</span>
                            ) : (
                              attempted.map((s) => (
                                <Badge
                                  key={s}
                                  variant={succeeded.includes(s) ? "default" : "outline"}
                                  className="text-[10px] h-4 px-1 font-normal"
                                >
                                  {s.replace("_", "-")}
                                </Badge>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.players_updated}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.entries_scored}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground">
                          {r.duration_ms != null ? `${(r.duration_ms / 1000).toFixed(1)}s` : "—"}
                        </td>
                        <td className="px-3 py-2 max-w-[200px] truncate text-xs text-destructive">
                          {r.error_message ?? ""}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="font-mono text-xs">{selected?.id.slice(0, 8)}</span>
              <span>·</span>
              <span>{selected?.run_type}</span>
              <Badge variant="outline" className={selected ? STATUS_STYLES[selected.status] : ""}>
                {selected?.status}
              </Badge>
            </DialogTitle>
          </DialogHeader>
          {selected && (
            <ScrollArea className="max-h-[60vh]">
              <dl className="text-sm space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="League" value={selected.league} />
                  <Field label="Gameweek" value={selected.gameweek} />
                  <Field label="Match" value={selected.match_id} />
                  <Field
                    label="Duration"
                    value={selected.duration_ms != null ? `${(selected.duration_ms / 1000).toFixed(2)}s` : null}
                  />
                  <Field label="Started" value={new Date(selected.started_at).toLocaleString()} />
                  <Field
                    label="Completed"
                    value={selected.completed_at ? new Date(selected.completed_at).toLocaleString() : "—"}
                  />
                  <Field label="Players updated" value={selected.players_updated} />
                  <Field label="Entries scored" value={selected.entries_scored} />
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <p className="text-xs uppercase text-muted-foreground mb-1">Attempted</p>
                    <pre className="text-xs bg-muted/50 rounded p-2 overflow-auto">
                      {JSON.stringify(selected.sources_attempted, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-muted-foreground mb-1">Succeeded</p>
                    <pre className="text-xs bg-muted/50 rounded p-2 overflow-auto">
                      {JSON.stringify(selected.sources_succeeded, null, 2)}
                    </pre>
                  </div>
                </div>
                {selected.error_message && (
                  <div className="mt-3">
                    <p className="text-xs uppercase text-muted-foreground mb-1">Error</p>
                    <pre className="text-xs bg-destructive/10 text-destructive rounded p-2 whitespace-pre-wrap">
                      {selected.error_message}
                    </pre>
                  </div>
                )}
              </dl>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

const Field = ({ label, value }: { label: string; value: unknown }) => (
  <div>
    <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
    <dd className="font-medium">{value == null || value === "" ? "—" : String(value)}</dd>
  </div>
);

export default PipelineRunsTable;
