import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Check, Pencil, X } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

const SOURCES = ["api_football", "fbref", "sofascore", "whoscored", "opta_f22"] as const;

interface UnmatchedRow {
  id: string;
  source: string;
  raw_name: string;
  raw_club: string | null;
  league: string | null;
  match_id: string | null;
  occurrences: number;
  closest_player_id: string | null;
  closest_player_name: string | null;
  closest_distance: number | null;
  last_seen_at: string;
}

interface ConflictRow {
  id: string;
  player_id: string | null;
  match_id: string;
  field: string;
  source_a: string;
  value_a: unknown;
  source_b: string;
  value_b: unknown;
  created_at: string;
}

interface PlayerOption {
  id: string;
  name: string;
  club: string;
  position: string;
}

interface MatchSourceCell {
  match: string;
  matchLabel: string;
  league: string;
  gameweek: number | null;
  sources: Record<string, "ok" | "none" | "error">;
}

const PipelineDataQuality = () => {
  return (
    <Tabs defaultValue="unmatched" className="space-y-3">
      <TabsList className="grid w-full grid-cols-3 max-w-lg">
        <TabsTrigger value="unmatched">Unmatched players</TabsTrigger>
        <TabsTrigger value="conflicts">Data conflicts</TabsTrigger>
        <TabsTrigger value="coverage">Coverage</TabsTrigger>
      </TabsList>
      <TabsContent value="unmatched">
        <UnmatchedPlayersPanel />
      </TabsContent>
      <TabsContent value="conflicts">
        <DataConflictsTabs />
      </TabsContent>
      <TabsContent value="coverage">
        <CoveragePanel />
      </TabsContent>
    </Tabs>
  );
};

/* ---------------- Unmatched players ---------------- */
const UnmatchedPlayersPanel = () => {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState<Record<string, string>>({});

  const { data: rows = [], isLoading } = useQuery<UnmatchedRow[]>({
    queryKey: ["pipeline-unmatched"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unmatched_players")
        .select("*")
        .eq("resolved", false)
        .order("occurrences", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as UnmatchedRow[];
    },
  });

  const { data: players = [] } = useQuery<PlayerOption[]>({
    queryKey: ["pipeline-players-pool"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("id, name, club, position")
        .order("name")
        .limit(2000);
      if (error) throw error;
      return (data ?? []) as PlayerOption[];
    },
  });

  const map = useMutation({
    mutationFn: async ({ unmatchedId, playerId }: { unmatchedId: string; playerId: string }) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("unmatched_players")
        .update({
          resolved: true,
          resolved_player_id: playerId,
          resolved_at: new Date().toISOString(),
          resolved_by: u.user?.id ?? null,
        })
        .eq("id", unmatchedId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mapped — pipeline will pick up the link on next run");
      qc.invalidateQueries({ queryKey: ["pipeline-unmatched"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const create = useMutation({
    mutationFn: async (row: UnmatchedRow) => {
      // Default to MID if we can't tell
      const { data: created, error: insErr } = await supabase
        .from("players")
        .insert({
          name: row.raw_name,
          club: row.raw_club ?? "Unknown",
          league: row.league ?? "EPL",
          position: "MID",
          is_active: true,
        })
        .select("id")
        .single();
      if (insErr) throw insErr;
      const { data: u } = await supabase.auth.getUser();
      const { error: updErr } = await supabase
        .from("unmatched_players")
        .update({
          resolved: true,
          resolved_player_id: created.id,
          resolved_at: new Date().toISOString(),
          resolved_by: u.user?.id ?? null,
        })
        .eq("id", row.id);
      if (updErr) throw updErr;
    },
    onSuccess: () => {
      toast.success("Player created and linked");
      qc.invalidateQueries({ queryKey: ["pipeline-unmatched"] });
      qc.invalidateQueries({ queryKey: ["pipeline-players-pool"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Unmatched players ({rows.length})</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">All clean — every collected name is mapped.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-y text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Source</th>
                  <th className="px-3 py-2 text-left font-medium">Name (raw)</th>
                  <th className="px-3 py-2 text-left font-medium">Club / League</th>
                  <th className="px-3 py-2 text-left font-medium">Closest</th>
                  <th className="px-3 py-2 text-right font-medium">Seen</th>
                  <th className="px-3 py-2 text-left font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const filter = (search[r.id] ?? "").toLowerCase();
                  const filteredPlayers = players
                    .filter((p) =>
                      !filter ? true : `${p.name} ${p.club}`.toLowerCase().includes(filter),
                    )
                    .slice(0, 50);
                  return (
                    <tr key={r.id} className="border-b last:border-b-0 align-top">
                      <td className="px-3 py-2">
                        <Badge variant="outline" className="text-xs">{r.source}</Badge>
                      </td>
                      <td className="px-3 py-2 font-medium">{r.raw_name}</td>
                      <td className="px-3 py-2 text-xs">
                        <div>{r.raw_club ?? "—"}</div>
                        <div className="text-muted-foreground">{r.league ?? ""}</div>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.closest_player_name ? (
                          <>
                            <span>{r.closest_player_name}</span>
                            <span className="text-muted-foreground">
                              {" "}(d={r.closest_distance})
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-xs whitespace-nowrap">
                        ×{r.occurrences}
                        <div className="text-muted-foreground">
                          {formatDistanceToNow(new Date(r.last_seen_at), { addSuffix: true })}
                        </div>
                      </td>
                      <td className="px-3 py-2 min-w-[260px]">
                        {editing === r.id ? (
                          <div className="space-y-2">
                            <Input
                              placeholder="Search players…"
                              value={search[r.id] ?? ""}
                              onChange={(e) =>
                                setSearch((s) => ({ ...s, [r.id]: e.target.value }))
                              }
                              className="h-8 text-xs"
                            />
                            <Select
                              onValueChange={(playerId) => map.mutate({ unmatchedId: r.id, playerId })}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Select player to map…" />
                              </SelectTrigger>
                              <SelectContent>
                                {filteredPlayers.map((p) => (
                                  <SelectItem key={p.id} value={p.id} className="text-xs">
                                    {p.name} — {p.club} ({p.position})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => create.mutate(r)}
                                disabled={create.isPending}
                              >
                                + Create new player
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => setEditing(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => setEditing(r.id)}
                            >
                              <Pencil className="h-3 w-3 mr-1" /> Map / create
                            </Button>
                            {r.closest_player_id && (r.closest_distance ?? 99) <= 1 && (
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() =>
                                  map.mutate({
                                    unmatchedId: r.id,
                                    playerId: r.closest_player_id!,
                                  })
                                }
                              >
                                <Check className="h-3 w-3 mr-1" /> Accept closest
                              </Button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

/* ---------------- Data conflicts (Pending + History) ---------------- */
const DataConflictsTabs = () => {
  return (
    <Tabs defaultValue="pending" className="space-y-3">
      <TabsList className="grid w-full grid-cols-2 max-w-sm">
        <TabsTrigger value="pending">Pending</TabsTrigger>
        <TabsTrigger value="history">Resolved history</TabsTrigger>
      </TabsList>
      <TabsContent value="pending">
        <DataConflictsPanel />
      </TabsContent>
      <TabsContent value="history">
        <ResolvedConflictsPanel />
      </TabsContent>
    </Tabs>
  );
};

const DataConflictsPanel = () => {
  const qc = useQueryClient();
  const [manual, setManual] = useState<Record<string, string>>({});

  const { data: rows = [], isLoading } = useQuery<ConflictRow[]>({
    queryKey: ["pipeline-conflicts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_conflicts")
        .select("id, player_id, match_id, field, source_a, value_a, source_b, value_b, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as ConflictRow[];
    },
  });

  const playerIds = [...new Set(rows.map((r) => r.player_id).filter(Boolean) as string[])];
  const { data: playerNames = {} } = useQuery({
    queryKey: ["pipeline-conflicts-players", playerIds.join(",")],
    queryFn: async () => {
      if (playerIds.length === 0) return {};
      const { data } = await supabase
        .from("players")
        .select("id, name, club")
        .in("id", playerIds);
      return Object.fromEntries((data ?? []).map((p) => [p.id, `${p.name} (${p.club})`]));
    },
    enabled: playerIds.length > 0,
  });

  const resolve = useMutation({
    mutationFn: async (params: { id: string; value: unknown }) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("data_conflicts")
        .update({
          status: "resolved",
          resolution_value: (params.value ?? null) as Json,
          resolved_at: new Date().toISOString(),
          resolved_by: u.user?.id ?? null,
        })
        .eq("id", params.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Conflict resolved");
      qc.invalidateQueries({ queryKey: ["pipeline-conflicts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("data_conflicts")
        .update({
          status: "dismissed",
          resolution_value: null,
          resolved_at: new Date().toISOString(),
          resolved_by: u.user?.id ?? null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Conflict dismissed");
      qc.invalidateQueries({ queryKey: ["pipeline-conflicts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pending data conflicts ({rows.length})</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No pending conflicts. 🎉</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-y text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Player</th>
                  <th className="px-3 py-2 text-left font-medium">Match</th>
                  <th className="px-3 py-2 text-left font-medium">Field</th>
                  <th className="px-3 py-2 text-left font-medium">Source A</th>
                  <th className="px-3 py-2 text-left font-medium">Source B</th>
                  <th className="px-3 py-2 text-left font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0 align-top">
                    <td className="px-3 py-2 text-xs">
                      {(playerNames as Record<string, string>)[r.player_id ?? ""] ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{r.match_id}</td>
                    <td className="px-3 py-2 font-medium">{r.field}</td>
                    <td className="px-3 py-2 text-xs">
                      <Badge variant="outline" className="mr-1">{r.source_a}</Badge>
                      <span className="font-mono">{JSON.stringify(r.value_a)}</span>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <Badge variant="outline" className="mr-1">{r.source_b}</Badge>
                      <span className="font-mono">{JSON.stringify(r.value_b)}</span>
                    </td>
                    <td className="px-3 py-2 min-w-[260px]">
                      <div className="flex flex-wrap gap-1 items-center">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => resolve.mutate({ id: r.id, value: r.value_a })}
                        >
                          Accept A
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => resolve.mutate({ id: r.id, value: r.value_b })}
                        >
                          Accept B
                        </Button>
                        <Input
                          placeholder="Manual…"
                          value={manual[r.id] ?? ""}
                          onChange={(e) => setManual((m) => ({ ...m, [r.id]: e.target.value }))}
                          className="h-7 w-20 text-xs"
                        />
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          disabled={!manual[r.id]}
                          onClick={() => {
                            const raw = manual[r.id];
                            // Try to parse as JSON (number/bool); fall back to string
                            let parsed: unknown = raw;
                            try {
                              parsed = JSON.parse(raw);
                            } catch {
                              /* keep string */
                            }
                            resolve.mutate({ id: r.id, value: parsed });
                          }}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-muted-foreground"
                          onClick={() => dismiss.mutate(r.id)}
                          disabled={dismiss.isPending}
                        >
                          <X className="h-3 w-3 mr-1" /> Dismiss
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

/* ---------------- Resolved / dismissed history ---------------- */
interface ResolvedConflictRow {
  id: string;
  player_id: string | null;
  match_id: string;
  field: string;
  source_a: string;
  value_a: unknown;
  source_b: string;
  value_b: unknown;
  status: string;
  resolution_value: unknown;
  resolved_at: string | null;
  resolved_by: string | null;
  notes: string | null;
}

const ResolvedConflictsPanel = () => {
  const [statusFilter, setStatusFilter] = useState<"all" | "resolved" | "dismissed">("all");

  const { data: rows = [], isLoading } = useQuery<ResolvedConflictRow[]>({
    queryKey: ["pipeline-conflicts-history", statusFilter],
    queryFn: async () => {
      let q = supabase
        .from("data_conflicts")
        .select(
          "id, player_id, match_id, field, source_a, value_a, source_b, value_b, status, resolution_value, resolved_at, resolved_by, notes",
        )
        .neq("status", "pending")
        .order("resolved_at", { ascending: false, nullsFirst: false })
        .limit(50);
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as ResolvedConflictRow[];
    },
  });

  const playerIds = [...new Set(rows.map((r) => r.player_id).filter(Boolean) as string[])];
  const resolverIds = [...new Set(rows.map((r) => r.resolved_by).filter(Boolean) as string[])];

  const { data: playerNames = {} } = useQuery({
    queryKey: ["pipeline-conflicts-history-players", playerIds.join(",")],
    queryFn: async () => {
      if (playerIds.length === 0) return {};
      const { data } = await supabase
        .from("players")
        .select("id, name, club")
        .in("id", playerIds);
      return Object.fromEntries((data ?? []).map((p) => [p.id, `${p.name} (${p.club})`]));
    },
    enabled: playerIds.length > 0,
  });

  const { data: resolverNames = {} } = useQuery({
    queryKey: ["pipeline-conflicts-history-resolvers", resolverIds.join(",")],
    queryFn: async () => {
      if (resolverIds.length === 0) return {};
      const { data } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", resolverIds);
      return Object.fromEntries(
        (data ?? []).map((p) => [p.id, p.display_name || p.email || p.id.slice(0, 8)]),
      );
    },
    enabled: resolverIds.length > 0,
  });

  const formatValue = (v: unknown) => {
    if (v === null || v === undefined) return "—";
    return typeof v === "string" ? v : JSON.stringify(v);
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Resolved history ({rows.length})</CardTitle>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All statuses</SelectItem>
            <SelectItem value="resolved" className="text-xs">Resolved only</SelectItem>
            <SelectItem value="dismissed" className="text-xs">Dismissed only</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No history yet for this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-y text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Player</th>
                  <th className="px-3 py-2 text-left font-medium">Match</th>
                  <th className="px-3 py-2 text-left font-medium">Field</th>
                  <th className="px-3 py-2 text-left font-medium">Source values</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Chosen value</th>
                  <th className="px-3 py-2 text-left font-medium">Resolved by</th>
                  <th className="px-3 py-2 text-right font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0 align-top">
                    <td className="px-3 py-2 text-xs">
                      {(playerNames as Record<string, string>)[r.player_id ?? ""] ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{r.match_id}</td>
                    <td className="px-3 py-2 font-medium text-xs">{r.field}</td>
                    <td className="px-3 py-2 text-xs">
                      <div>
                        <Badge variant="outline" className="mr-1">{r.source_a}</Badge>
                        <span className="font-mono">{formatValue(r.value_a)}</span>
                      </div>
                      <div className="mt-1">
                        <Badge variant="outline" className="mr-1">{r.source_b}</Badge>
                        <span className="font-mono">{formatValue(r.value_b)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <Badge
                        variant={r.status === "resolved" ? "default" : "secondary"}
                        className="text-xs"
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {r.status === "dismissed" ? (
                        <span className="text-muted-foreground italic">dismissed</span>
                      ) : (
                        formatValue(r.resolution_value)
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {(resolverNames as Record<string, string>)[r.resolved_by ?? ""] ??
                        (r.resolved_by ? r.resolved_by.slice(0, 8) : "—")}
                    </td>
                    <td className="px-3 py-2 text-right text-xs whitespace-nowrap text-muted-foreground">
                      {r.resolved_at
                        ? formatDistanceToNow(new Date(r.resolved_at), { addSuffix: true })
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};


const CoveragePanel = () => {
  // Pull last 5 gameweeks (any league), then their matches, then which sources reported.
  const { data: gws = [] } = useQuery({
    queryKey: ["pipeline-coverage-gws"],
    queryFn: async () => {
      const { data } = await supabase
        .from("gameweeks")
        .select("id, league, gw_number, status")
        .order("gw_number", { ascending: false })
        .limit(5);
      return data ?? [];
    },
  });

  const { data: matches = [] } = useQuery({
    queryKey: ["pipeline-coverage-matches", gws.map((g) => `${g.league}-${g.gw_number}`).join(",")],
    queryFn: async () => {
      if (gws.length === 0) return [];
      const filters = gws.map((g) => `(league.eq.${g.league},gameweek.eq.${g.gw_number})`).join(",");
      const { data } = await supabase
        .from("matches")
        .select("id, external_id, league, gameweek, home_team, away_team, status")
        .or(filters)
        .order("gameweek", { ascending: false })
        .limit(200);
      return data ?? [];
    },
    enabled: gws.length > 0,
  });

  const { data: rawCoverage = {} } = useQuery({
    queryKey: ["pipeline-coverage-raw", matches.map((m) => m.external_id).join(",")],
    queryFn: async () => {
      const ids = matches.map((m) => m.external_id).filter(Boolean) as string[];
      if (ids.length === 0) return {};
      const { data } = await supabase
        .from("raw_player_stats")
        .select("match_id, source")
        .in("match_id", ids);
      const out: Record<string, Set<string>> = {};
      for (const r of data ?? []) {
        out[r.match_id] = out[r.match_id] ?? new Set();
        out[r.match_id].add(r.source);
      }
      return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
    },
    enabled: matches.length > 0,
  });

  const cells: MatchSourceCell[] = useMemo(() => {
    return matches.map((m) => {
      const ext = m.external_id ?? "";
      const sourcesPresent = (rawCoverage as Record<string, string[]>)[ext] ?? [];
      const sources: Record<string, "ok" | "none" | "error"> = {};
      for (const s of SOURCES) {
        sources[s] = sourcesPresent.includes(s) ? "ok" : "none";
      }
      return {
        match: m.id,
        matchLabel: `${m.home_team} v ${m.away_team}`,
        league: m.league,
        gameweek: m.gameweek,
        sources,
      };
    });
  }, [matches, rawCoverage]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Coverage — last {gws.length} gameweek{gws.length === 1 ? "" : "s"}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {cells.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No matches found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-y text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">League</th>
                  <th className="px-3 py-2 text-left font-medium">GW</th>
                  <th className="px-3 py-2 text-left font-medium">Match</th>
                  {SOURCES.map((s) => (
                    <th key={s} className="px-2 py-2 text-center font-medium">{s.replace("_", "-")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cells.map((c) => (
                  <tr key={c.match} className="border-b last:border-b-0">
                    <td className="px-3 py-2 text-xs">{c.league}</td>
                    <td className="px-3 py-2 text-xs">{c.gameweek}</td>
                    <td className="px-3 py-2 truncate max-w-[260px]">{c.matchLabel}</td>
                    {SOURCES.map((s) => {
                      const state = c.sources[s];
                      const cls =
                        state === "ok"
                          ? "bg-emerald-500/30"
                          : state === "error"
                            ? "bg-destructive/30"
                            : "bg-muted";
                      return (
                        <td key={s} className="px-2 py-2 text-center">
                          <div className={`inline-block w-5 h-5 rounded ${cls}`} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex gap-3 px-3 py-2 text-xs text-muted-foreground border-t">
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-emerald-500/30 inline-block" /> data received
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-muted inline-block" /> no data
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-destructive/30 inline-block" /> error
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PipelineDataQuality;
