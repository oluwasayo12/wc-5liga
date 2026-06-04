import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Activity, Database, ShieldAlert, Zap } from "lucide-react";
import { toast } from "sonner";
import PipelineLiveMatches from "./pipeline/PipelineLiveMatches";
import PipelineRunsTable from "./pipeline/PipelineRunsTable";
import PipelineDataQuality from "./pipeline/PipelineDataQuality";
import PipelineSourceHealth from "./pipeline/PipelineSourceHealth";

const SOURCES = ["api_football", "fbref", "sofascore", "whoscored", "opta_f22"] as const;

const AdminPipeline = () => {
  const qc = useQueryClient();

  // Detect any live match → enables 30s auto-refresh on the runs table
  const { data: liveMatchCount = 0 } = useQuery({
    queryKey: ["pipeline-live-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("matches")
        .select("id", { count: "exact", head: true })
        .eq("status", "live");
      return count ?? 0;
    },
    refetchInterval: 30_000,
  });

  // Counts for the header chips
  const { data: counts } = useQuery({
    queryKey: ["pipeline-counts"],
    queryFn: async () => {
      const [pending, unmatched, runsToday] = await Promise.all([
        supabase
          .from("data_conflicts")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        supabase
          .from("unmatched_players")
          .select("id", { count: "exact", head: true })
          .eq("resolved", false),
        supabase
          .from("pipeline_runs")
          .select("id", { count: "exact", head: true })
          .gte("started_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
      ]);
      return {
        pendingConflicts: pending.count ?? 0,
        unmatched: unmatched.count ?? 0,
        runs24h: runsToday.count ?? 0,
      };
    },
    refetchInterval: liveMatchCount > 0 ? 30_000 : 60_000,
  });

  const reqForceCollect = useMutation({
    mutationFn: async (matchId: string) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { error } = await supabase.from("pipeline_force_actions").insert({
        action: "collect_match",
        match_id: matchId,
        requested_by: u.user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Force collect queued — pipeline will pick it up on next tick");
      qc.invalidateQueries({ queryKey: ["pipeline-runs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reqForceScore = useMutation({
    mutationFn: async (gameweekId: string) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { error } = await supabase.from("pipeline_force_actions").insert({
        action: "score_gameweek",
        gameweek_id: gameweekId,
        requested_by: u.user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Force score queued — entries will be scored on next pipeline tick");
      qc.invalidateQueries({ queryKey: ["pipeline-runs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="h-6 w-6 text-primary" />
            Pipeline Monitor
          </h1>
          <p className="text-sm text-muted-foreground">
            Live data collection, scoring runs, and data quality — across {SOURCES.length} sources.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="gap-1.5">
            <Activity className="h-3 w-3" />
            {liveMatchCount} live match{liveMatchCount === 1 ? "" : "es"}
          </Badge>
          <Badge variant="outline" className="gap-1.5">
            <Zap className="h-3 w-3" />
            {counts?.runs24h ?? 0} runs / 24h
          </Badge>
          <Badge
            variant={(counts?.pendingConflicts ?? 0) > 0 ? "destructive" : "outline"}
            className="gap-1.5"
          >
            <ShieldAlert className="h-3 w-3" />
            {counts?.pendingConflicts ?? 0} conflicts
          </Badge>
          <Badge
            variant={(counts?.unmatched ?? 0) > 0 ? "secondary" : "outline"}
            className="gap-1.5"
          >
            <Database className="h-3 w-3" />
            {counts?.unmatched ?? 0} unmatched players
          </Badge>
        </div>
      </div>

      <PipelineSourceHealth />

      <PipelineLiveMatches
        onForceCollect={(matchId) => reqForceCollect.mutate(matchId)}
        onForceScore={(gameweekId) => reqForceScore.mutate(gameweekId)}
        isForcing={reqForceCollect.isPending || reqForceScore.isPending}
      />

      <PipelineRunsTable autoRefresh={liveMatchCount > 0} />

      <PipelineDataQuality />
    </div>
  );
};

export default AdminPipeline;
